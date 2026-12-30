/**
 * Prescription drafts on one device, kept in step with the doctor's other
 * devices. Every change lands here first and stays `dirty` until the server
 * has it. Storage, the outbox and the network are passed in, so this runs in
 * tests without a browser.
 */

import type { Patient } from "../api/types";
import type { RxContentV2 } from "../editor/content";
import type { SavedRx } from "../editor/store/VisitStore";

export const DRAFT_DAYS = 14;
export const DRAFT_MS = DRAFT_DAYS * 86_400_000;
/** Quiet time before an autosaved draft is uploaded, and the longest wait while the doctor keeps writing. */
export const UPLOAD_IDLE_MS = 5_000;
export const UPLOAD_MAX_MS = 30_000;
const RETRY_MS = 5 * 60_000;
const MAX_BASES = 40;

export type Draft = {
  id: string;
  patient: Patient;
  content: RxContentV2;
  savedAt: string;
  /** The saved prescription this changes, so saving again replaces it instead of making a second one. */
  saved?: SavedRx;
  /** True after Save draft. New prescription then keeps this draft in the list. */
  kept?: boolean;
  version?: string;
  /** Not on the server yet. */
  waiting?: boolean;
};

export type DraftRecord = {
  /** Key on this device; never changes. */
  id: string;
  /** Key on the server, when it differs from `id`. */
  rid?: string;
  patientId: string;
  patient?: Patient;
  content?: RxContentV2;
  saved?: SavedRx;
  kept?: boolean;
  savedAt: string;
  version: string;
  /** Versions the server may hold that this edit builds on, newest first. */
  bases: string[];
  /** Server key for these edits if another device changed the draft meanwhile. */
  fork?: string;
  dirty: boolean;
  deleted?: boolean;
  /** The server refused this version: it stays here and is tried again later. */
  refusedAt?: number;
};

export type RemoteDraft = {
  id: string;
  patientId: string;
  version: string;
  savedAt: string;
  deleted?: boolean;
  content?: RxContentV2;
  saved?: SavedRx;
  kept?: boolean;
  patient?: Patient;
};

export type DraftPage = { rev: number; hasMore: boolean; serverTime: string; drafts: RemoteDraft[] };
export type DraftOp = { type: "rxDraft.put" | "rxDraft.delete"; payload: Record<string, unknown> };
export type DraftAck = { version: string; applied: boolean; serverId: string };
export type DraftChange = { id: string; patientId: string; draft: Draft | null };
/** What a pull was asked for; an answer overtaken by a push is not used. */
export type PullTicket = { since: number; epoch: number };

export type DraftDeps = {
  load(): Promise<{ records: DraftRecord[]; rev: number }>;
  save(put: DraftRecord[], remove: string[], rev: number): Promise<boolean>;
  /** Synchronous copy that survives the page closing before `save` ends. */
  journal: { read(): DraftRecord[]; write(records: DraftRecord[]): void };
  /** Queues ops, replacing waiting ops for the same draft. */
  send(ops: DraftOp[]): void;
  /** Version of the waiting op for this server key, if any. */
  queued(id: string): string | undefined;
  fetch(since: number): Promise<DraftPage>;
  online(): boolean;
  now?(): number;
  uuid?(): string;
};

const serverId = (r: DraftRecord) => r.rid ?? r.id;
const keyed = (id: string, rid: string) => (rid !== id ? { rid } : {});

export const isExpired = (savedAt: string, now: number) => !(Date.parse(savedAt) >= now - DRAFT_MS);

/** Same data whatever the key order: the server's JSON store reorders keys. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : stableJson(x))).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

export const sameContent = (a: unknown, b: unknown) => stableJson(a) === stableJson(b);

/** Drafts from before syncing were keyed by patient and have no version: they are uploaded once. */
export function upgradeRecord(r: DraftRecord): DraftRecord {
  if (r.version) return r;
  return { ...r, patientId: r.patientId ?? r.patient?.id ?? r.id, version: crypto.randomUUID(), bases: [], fork: crypto.randomUUID(), dirty: true };
}

/** Of two copies of one record, the one to keep. */
export function newerRecord(a: DraftRecord, b: DraftRecord): DraftRecord {
  if (a.version === b.version) return a.dirty ? b : a;
  if (b.bases.includes(a.version)) return b;
  if (a.bases.includes(b.version)) return a;
  return Date.parse(b.savedAt) > Date.parse(a.savedAt) ? b : a;
}

export function toDraft(r: DraftRecord): Draft | null {
  if (r.deleted || !r.content || !r.patient) return null;
  return {
    id: r.id,
    patient: r.patient,
    content: r.content,
    savedAt: r.savedAt,
    version: r.version,
    ...(r.saved ? { saved: r.saved } : {}),
    ...(r.kept ? { kept: true } : {}),
    ...(r.dirty ? { waiting: true } : {}),
  };
}

export function draftOp(r: DraftRecord): DraftOp {
  const head = { id: serverId(r), patientId: r.patientId, version: r.version, bases: r.bases, ...(r.fork ? { forkId: r.fork } : {}), updatedAt: r.savedAt };
  if (r.deleted) return { type: "rxDraft.delete", payload: head };
  return { type: "rxDraft.put", payload: { ...head, content: r.content, kept: !!r.kept, ...(r.saved ? { saved: r.saved } : {}) } };
}

const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export class DraftStore {
  private deps: DraftDeps;
  private records = new Map<string, DraftRecord>();
  private rev = 0;
  private epoch = 0;
  private loading: Promise<void> | null = null;
  private loaded = false;
  private pending = new Map<string, DraftRecord>();
  private removed = new Set<string>();
  private writing: Promise<boolean> = Promise.resolve(true);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private firstWait = 0;
  private pulling: Promise<void> | null = null;
  private listeners = new Set<(changes: DraftChange[]) => void>();
  private watchers = new Set<() => void>();
  private offset = 0;
  /** Server keys seen during a full pull. */
  private seen: Set<string> | null = null;
  /** A server version was passed over while ours waited: pull everything once ours is settled. */
  private recheck = false;

  constructor(deps: DraftDeps) {
    this.deps = deps;
  }

  private clock() {
    return this.deps.now?.() ?? Date.now();
  }

  /** The server's clock, as far as this device knows it. */
  now() {
    return this.clock() + this.offset;
  }

  private uuid() {
    return this.deps.uuid?.() ?? crypto.randomUUID();
  }

  ready(): Promise<void> {
    this.loading ??= (async () => {
      const stored = await this.deps.load().catch(() => ({ records: [] as DraftRecord[], rev: 0 }));
      this.rev = stored.rev;
      for (const raw of stored.records) {
        const r = upgradeRecord(raw);
        this.records.set(r.id, r);
        if (r !== raw) this.pending.set(r.id, r);
      }
      for (const j of this.deps.journal.read()) {
        const have = this.records.get(j.id);
        if (!have || (have.version !== j.version && newerRecord(have, j) === j)) {
          this.records.set(j.id, j);
          this.pending.set(j.id, j);
        }
      }
      this.loaded = true;
      this.sweep();
      await this.persist();
    })();
    return this.loading;
  }

  get isReady() {
    return this.loaded;
  }

  /** Changes made on other devices or in other tabs. */
  onRemote(fn: (changes: DraftChange[]) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  /** Any change, for lists. */
  watch(fn: () => void) {
    this.watchers.add(fn);
    return () => void this.watchers.delete(fn);
  }

  private changed(remote: DraftChange[] = []) {
    if (remote.length) this.listeners.forEach((fn) => fn(remote));
    this.watchers.forEach((fn) => fn());
  }

  private set(r: DraftRecord) {
    this.records.set(r.id, r);
    this.pending.set(r.id, r);
    this.removed.delete(r.id);
  }

  private drop(id: string) {
    this.records.delete(id);
    this.pending.delete(id);
    this.removed.add(id);
  }

  private journalNow() {
    this.deps.journal.write([...this.pending.values()].filter((r) => r.dirty));
  }

  private persist(): Promise<boolean> {
    if (this.pending.size) this.journalNow();
    const run = async () => {
      const put = [...this.pending.values()];
      const remove = [...this.removed];
      this.removed.clear();
      const ok = await this.deps.save(put, remove, this.rev).catch(() => false);
      for (const r of put) if (this.pending.get(r.id) === r) this.pending.delete(r.id);
      if (ok) this.journalNow();
      return ok;
    };
    this.writing = this.writing.then(run, run);
    return this.writing;
  }

  /** Drops drafts older than 14 days. */
  private sweep(): boolean {
    const now = this.now();
    let any = false;
    for (const r of [...this.records.values()]) {
      if (isExpired(r.savedAt, now)) {
        this.drop(r.id);
        any = true;
      }
    }
    return any;
  }

  /** Live drafts, newest first. */
  list(): Draft[] {
    if (this.sweep()) void this.persist();
    return [...this.records.values()]
      .map(toDraft)
      .filter((d): d is Draft => !!d)
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  forPatient(patientId: string): Draft[] {
    return this.list().filter((d) => d.patient.id === patientId);
  }

  get(id: string): Draft | null {
    const r = this.records.get(id);
    return r && !isExpired(r.savedAt, this.now()) ? toDraft(r) : null;
  }

  get waiting(): number {
    let n = 0;
    for (const r of this.records.values()) if (r.dirty && !r.refusedAt) n++;
    return n;
  }

  private next(prev: DraftRecord | undefined) {
    return {
      version: this.uuid(),
      bases: !prev ? [] : prev.dirty ? prev.bases : [prev.version],
      fork: (prev?.dirty && prev.fork) || this.uuid(),
      dirty: true,
      savedAt: new Date(this.now()).toISOString(),
    };
  }

  /**
   * Keeps a draft. `expect` is the version the writer last saw: when the
   * draft changed elsewhere since, this is kept as a separate draft.
   */
  put(
    id: string | null,
    input: { patient: Patient; content: RxContentV2; saved?: SavedRx | null; kept?: boolean },
    opts: { expect?: string; now?: boolean } = {},
  ): { draft: Draft; stored: Promise<boolean> } {
    let prev = id ? this.records.get(id) : undefined;
    if (prev && opts.expect && prev.version !== opts.expect) prev = undefined;
    const kept = input.kept === true || (!!prev && !prev.deleted && prev.kept === true);
    const content = plain(input.content);
    const saved = input.saved ? plain(input.saved) : undefined;
    if (prev && !prev.deleted && !!prev.kept === kept && sameContent(prev.content, content) && sameContent(prev.saved, saved)) {
      if (opts.now) this.upload();
      return { draft: toDraft(prev)!, stored: this.writing };
    }
    const r: DraftRecord = {
      id: prev?.id ?? this.uuid(),
      ...(prev?.rid ? { rid: prev.rid } : {}),
      patientId: input.patient.id,
      patient: plain(input.patient),
      content,
      ...(saved ? { saved } : {}),
      ...(kept ? { kept } : {}),
      ...this.next(prev),
    };
    this.set(r);
    const stored = this.persist();
    this.changed();
    // Offline it waits in the outbox at once, so the sync status counts it.
    if (opts.now || !this.deps.online()) this.upload();
    else this.later();
    return { draft: toDraft(r)!, stored };
  }

  remove(id: string, expect?: string): Promise<boolean> {
    const prev = this.records.get(id);
    if (!prev || prev.deleted || (expect && prev.version !== expect)) return this.writing;
    const next = this.next(prev);
    // Never handed to the outbox: there is nothing to tell the server.
    if (!next.bases.length) this.drop(id);
    else this.set({ id, ...(prev.rid ? { rid: prev.rid } : {}), patientId: prev.patientId, deleted: true, ...next });
    const stored = this.persist();
    this.changed();
    this.upload();
    return stored;
  }

  /** These patients were deleted: their drafts go with them. */
  dropPatients(ids: string[]) {
    const gone = [...this.records.values()].filter((r) => ids.includes(r.patientId));
    if (!gone.length) return;
    for (const r of gone) this.drop(r.id);
    void this.persist();
    this.changed(gone.filter((r) => !r.deleted).map((r) => ({ id: r.id, patientId: r.patientId, draft: null })));
  }

  private later() {
    const t = this.clock();
    if (this.timer) clearTimeout(this.timer);
    else this.firstWait = t;
    const wait = Math.max(0, Math.min(UPLOAD_IDLE_MS, this.firstWait + UPLOAD_MAX_MS - t));
    this.timer = setTimeout(() => this.upload(), wait);
  }

  /** Hands every unsent change to the outbox now. */
  upload() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.loaded) return;
    const ops: DraftOp[] = [];
    const now = this.now();
    for (const r of this.records.values()) {
      if (!r.dirty || isExpired(r.savedAt, now)) continue;
      if (r.refusedAt && now - r.refusedAt < RETRY_MS) continue;
      if (this.deps.queued(serverId(r)) === r.version) continue;
      ops.push(draftOp({ ...r, bases: r.bases.filter((b) => b !== r.version) }));
      // From here on the server may hold this version, so later edits build on it.
      if (!r.bases.includes(r.version)) this.set({ ...r, bases: [r.version, ...r.bases].slice(0, MAX_BASES) });
    }
    if (!ops.length) return;
    void this.persist();
    this.deps.send(ops);
  }

  /** Before each sync round: expired drafts go, and offline edits or lost ops go to the outbox. */
  prepare(offline: boolean) {
    if (this.sweep()) {
      void this.persist();
      this.changed();
    }
    if (offline || !this.timer) this.upload();
  }

  private find(fn: (r: DraftRecord) => boolean) {
    for (const r of this.records.values()) if (fn(r)) return r;
    return undefined;
  }

  private settle(r: DraftRecord, rid: string) {
    if (r.deleted) return this.drop(r.id);
    const { refusedAt: _a, rid: _b, fork: _c, ...rest } = r;
    this.set({ ...rest, ...keyed(r.id, rid), bases: [], dirty: false });
    this.seen?.add(rid);
  }

  private resync() {
    this.rev = 0;
    this.seen = null;
    this.recheck = false;
  }

  /** The server answered a push. `applied: false` means it kept what it had. */
  ack(acks: DraftAck[], refused: string[] = []) {
    if (!acks.length && !refused.length) return;
    const remote: DraftChange[] = [];
    this.epoch++;
    for (const a of acks) {
      const r = this.find((x) => x.dirty && (x.version === a.version || x.bases.includes(a.version)));
      if (!r) continue;
      if (a.applied && a.serverId !== serverId(r)) this.recheck = true;
      if (r.version === a.version) {
        if (a.applied) this.settle(r, a.serverId);
        else {
          this.drop(r.id);
          this.recheck = true;
          if (!r.deleted) remote.push({ id: r.id, patientId: r.patientId, draft: null });
        }
        continue;
      }
      const at = r.bases.indexOf(a.version);
      const { rid: _rid, ...rest } = r;
      if (a.applied) this.set({ ...rest, ...keyed(r.id, a.serverId), bases: r.bases.slice(0, at + 1) });
      else {
        // The server kept another device's work, so later edits here become a draft of their own.
        this.recheck = true;
        this.set({ ...rest, rid: r.fork ?? this.uuid(), fork: this.uuid(), bases: r.bases.slice(0, at) });
      }
    }
    for (const v of refused) {
      const r = this.find((x) => x.dirty && x.version === v);
      if (r) this.set({ ...r, refusedAt: this.now() });
    }
    if (this.recheck && !this.waiting) this.resync();
    void this.persist();
    this.changed(remote);
  }

  ticket(): PullTicket {
    return { since: this.rev, epoch: this.epoch };
  }

  /** Takes in changes from the server. False when the answer was out of date and should be asked again. */
  async receive(page: DraftPage, t: PullTicket): Promise<boolean> {
    const server = Date.parse(page.serverTime);
    if (!Number.isNaN(server)) {
      const off = server - this.clock();
      this.offset = Math.abs(off) > 60_000 ? off : 0;
    }
    if (t.since !== this.rev || t.epoch !== this.epoch) return false;
    if (t.since === 0) this.seen = new Set();
    const remote: DraftChange[] = [];
    const tell = (r: DraftRecord, draft: Draft | null) => remote.push({ id: r.id, patientId: r.patientId, draft });
    let touched = false;

    for (const d of page.drafts) {
      this.seen?.add(d.id);
      // One of our own writes, wherever the server put it.
      const ours = this.find((x) => x.dirty && x.patientId === d.patientId && (x.version === d.version || x.bases.includes(d.version)));
      if (ours) {
        touched = true;
        if (serverId(ours) !== d.id) this.recheck = true;
        if (ours.version === d.version) this.settle(ours, d.id);
        else {
          const { rid: _rid, ...rest } = ours;
          this.set({ ...rest, ...keyed(ours.id, d.id), bases: ours.bases.slice(0, ours.bases.indexOf(d.version) + 1) });
        }
        continue;
      }
      let r = this.find((x) => serverId(x) === d.id);
      if (r?.version === d.version) continue;
      touched = true;
      if (r?.dirty) {
        // Changed on both sides. Ours moves to the key the server will give it; theirs is shown too.
        if (r.deleted) this.drop(r.id);
        else {
          this.recheck = true;
          this.set({ ...r, rid: r.fork ?? this.uuid(), fork: this.uuid() });
        }
        r = undefined;
      }
      if (d.deleted || !d.content || !d.patient) {
        if (r) {
          this.drop(r.id);
          tell(r, null);
        }
        continue;
      }
      const id = r?.id ?? (this.records.has(d.id) ? this.uuid() : d.id);
      const next: DraftRecord = {
        id,
        ...keyed(id, d.id),
        patientId: d.patientId,
        patient: d.patient,
        content: d.content,
        ...(d.saved ? { saved: d.saved } : {}),
        ...(d.kept ? { kept: true } : {}),
        savedAt: d.savedAt,
        version: d.version,
        bases: [],
        dirty: false,
      };
      this.set(next);
      tell(next, toDraft(next));
    }

    this.rev = page.rev;
    if (this.seen && !page.hasMore) {
      for (const r of [...this.records.values()]) {
        if (!r.dirty && !this.seen.has(serverId(r))) {
          this.drop(r.id);
          tell(r, null);
          touched = true;
        }
      }
      this.seen = null;
    }
    if (this.recheck && !this.waiting && !page.hasMore) {
      this.resync();
      touched = true;
    }
    if (touched || t.since !== this.rev) {
      this.changed(remote);
      await this.persist();
    }
    return true;
  }

  /** Fetches other devices' changes now. Never throws. */
  pull(): Promise<void> {
    this.pulling ??= (async () => {
      try {
        await this.ready();
        for (let i = 0; i < 20; i++) {
          const t = this.ticket();
          const page = await this.deps.fetch(t.since);
          const used = await this.receive(page, t);
          if (used && !page.hasMore && this.rev === page.rev) break;
        }
      } catch {
        // Offline: the copy on this device stays usable.
      } finally {
        this.pulling = null;
      }
    })();
    return this.pulling;
  }

  /** Another tab of this browser changed the stored drafts. */
  async reload() {
    await this.ready();
    await this.writing;
    const stored = await this.deps.load().catch(() => null);
    if (!stored || this.pending.size) return;
    const remote: DraftChange[] = [];
    const ids = new Set<string>();
    for (const raw of stored.records) {
      const r = upgradeRecord(raw);
      ids.add(r.id);
      const have = this.records.get(r.id);
      this.records.set(r.id, r);
      if (have?.version !== r.version && !(r.deleted && (!have || have.deleted))) remote.push({ id: r.id, patientId: r.patientId, draft: toDraft(r) });
    }
    for (const r of [...this.records.values()]) {
      if (ids.has(r.id)) continue;
      this.records.delete(r.id);
      if (!r.deleted) remote.push({ id: r.id, patientId: r.patientId, draft: null });
    }
    if (this.rev !== stored.rev) {
      this.rev = stored.rev;
      this.seen = null;
    }
    this.epoch++;
    this.changed(remote);
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
