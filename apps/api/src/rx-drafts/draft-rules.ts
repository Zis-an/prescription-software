/**
 * Rules for prescription drafts shared across a doctor's devices (pure: no database).
 *
 * Every write has its own `version` and names the versions it builds on
 * (`bases`). A write that builds on what the server holds replaces it. When
 * another device wrote in between, both versions are kept as separate drafts.
 */

import { ContentError } from "../prescriptions/content";

export const DRAFT_DAYS = 14;
export const DRAFT_MS = DRAFT_DAYS * 86_400_000;
export const MAX_DRAFT_CHARS = 500_000;
export const MAX_DRAFTS_PER_DOCTOR = 300;
const MAX_BASES = 40;
const MAX_HISTORY = 60;

const ID = /^[A-Za-z0-9_-]{1,100}$/;
const LISTS = ["cc", "hx", "inv", "dx", "rx", "plan", "adv", "groupsApplied"];

export type SavedLink = { id: string; verifyCode?: string; shareToken?: string; authoredOn: string; snapshot: string };

export type DraftWrite = {
  id: string;
  patientId: string;
  version: string;
  bases: string[];
  /** Id to use when this write has to become a separate draft. */
  forkId: string;
  savedAt: Date;
  /** Null for a delete. */
  body: { content: Record<string, unknown>; saved: SavedLink | null; kept: boolean } | null;
};

export type StoredDraft = { id: string; version: string; history: string[]; deleted: boolean };

export type DraftPlan =
  | { kind: "replay"; id: string }
  | { kind: "write"; id: string; history: string[] }
  | { kind: "skip"; id: string };

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

function id(v: unknown, name: string): string {
  if (typeof v !== "string" || !ID.test(v)) throw new ContentError(`${name} must be 1–100 letters, digits, - or _`);
  return v;
}

const time = (v: unknown) => (typeof v === "string" ? Date.parse(v) : NaN);

/**
 * The edit time on the server's clock. `sentAt` is the device's clock when it
 * sent the write, so a wrong device clock neither ages nor extends a draft.
 */
export function draftTime(updatedAt: unknown, sentAt: unknown, now = Date.now()): Date {
  const at = time(updatedAt);
  if (Number.isNaN(at)) throw new ContentError("updatedAt must be a date");
  const sent = time(sentAt);
  const age = Number.isNaN(sent) ? now - at : sent - at;
  return new Date(now - Math.max(0, age));
}

export const draftExpired = (savedAt: Date, now = Date.now()) => savedAt.getTime() < now - DRAFT_MS;

/** Postgres JSON refuses NUL characters and broken surrogate pairs. */
function storable<T>(v: T): T {
  const fix = (s: string) => s.replace(/\u0000/g, "").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD");
  if (typeof v === "string") return fix(v) as T;
  if (Array.isArray(v)) return v.map(storable) as T;
  const o = obj(v);
  if (!o) return v;
  return Object.fromEntries(Object.entries(o).filter(([k]) => k !== "__proto__").map(([k, x]) => [fix(k), storable(x)])) as T;
}

/** A draft comes back exactly as written, half-filled rows included: only its outline is checked. */
function content(v: unknown): Record<string, unknown> {
  const c = obj(v);
  if (!c || c.schemaVersion !== 2) throw new ContentError("content must be a version 2 prescription");
  const oe = obj(c.oe);
  if (!oe || !obj(oe.vitals) || !Array.isArray(oe.findings)) throw new ContentError("content.oe is missing");
  for (const k of LISTS) if (!Array.isArray(c[k])) throw new ContentError(`content.${k} must be a list`);
  for (const k of ["physio", "diet", "vax"]) if (c[k] !== undefined && !Array.isArray(c[k])) throw new ContentError(`content.${k} must be a list`);
  return c;
}

function savedLink(v: unknown): SavedLink | null {
  const s = obj(v);
  if (!s) return null;
  const text = (x: unknown) => (typeof x === "string" && x ? x.slice(0, 200) : undefined);
  if (typeof s.snapshot !== "string") throw new ContentError("saved.snapshot must be text");
  return {
    id: id(s.id, "saved.id"),
    ...(text(s.verifyCode) ? { verifyCode: text(s.verifyCode) } : {}),
    ...(text(s.shareToken) ? { shareToken: text(s.shareToken) } : {}),
    authoredOn: text(s.authoredOn) ?? "",
    snapshot: s.snapshot,
  };
}

export function cleanDraftWrite(type: "put" | "delete", p: Record<string, unknown>, now = Date.now()): DraftWrite {
  const bases = Array.isArray(p.bases) ? p.bases.filter((b): b is string => typeof b === "string" && ID.test(b)).slice(0, MAX_BASES) : [];
  const version = id(p.version, "version");
  const head = {
    id: id(p.id, "id"),
    patientId: id(p.patientId, "patientId"),
    version,
    bases,
    forkId: p.forkId === undefined ? `f-${version}`.slice(0, 100) : id(p.forkId, "forkId"),
    savedAt: draftTime(p.updatedAt, p.sentAt, now),
  };
  if (type === "delete") return { ...head, body: null };
  const body = { content: content(p.content), saved: savedLink(p.saved), kept: p.kept === true };
  if (JSON.stringify(body).length > MAX_DRAFT_CHARS) throw new ContentError("This draft is too large to sync");
  return { ...head, body: storable(body) };
}

const remember = (w: DraftWrite, earlier: string[] = []) => [...new Set([w.version, ...w.bases, ...earlier])].slice(0, MAX_HISTORY);

/** Where a write goes. `rows` are this doctor's drafts for the patient, deleted ones included. */
export function planDraftWrite(rows: StoredDraft[], w: DraftWrite): DraftPlan {
  const seen = rows.find((r) => r.version === w.version || r.history.includes(w.version));
  if (seen) return { kind: "replay", id: seen.id };

  const base = rows.find((r) => w.bases.includes(r.version));
  if (base) return { kind: "write", id: base.id, history: remember(w, base.history) };

  const same = rows.find((r) => r.id === w.id);
  if (!same) return { kind: "write", id: w.id, history: remember(w) };

  // Another device wrote in between. A delete leaves that unseen work alone.
  if (!w.body) return { kind: "skip", id: same.id };
  // A deleted draft is not brought back under its old id either: the writing becomes a draft of its own.
  const taken = rows.some((r) => r.id === w.forkId);
  return { kind: "write", id: taken ? `f-${w.version}`.slice(0, 100) : w.forkId, history: remember(w) };
}
