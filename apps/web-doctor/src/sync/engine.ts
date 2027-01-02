/**
 * Doctor React sync client — same outbox contract as clinical-os-doctor/sync-engine.js
 * (JWT push/pull, encrypted SQLite outbox via Electron preload when present).
 */

import { authFetch, clearAuth, getSession, getToken } from "../api/client";
import { applyPullToEhr, dropSharedEhr, hasEhr, hydrateEhr, keepWaitingRx } from "../lib/ehr";
import { recordError } from "../lib/errorJournal";
import { getOrgPublicCached } from "../lib/orgControls";
import { afterPush, claimOps, isDraftOp, opsFor, pushBatch, withDraftOps, type OutboxOp } from "./outboxRules";

const OUTBOX_KEY = "clinicalos.sync.outbox.v1";
const META_KEY = "clinicalos.sync.meta.v1";
const CONFLICTS_KEY = "clinicalos.sync.conflicts.v1";
const MAX_ATTEMPTS = 8;

export type SyncOp = OutboxOp;

export type SyncStatus = {
  state: "offline" | "syncing" | "online" | "error";
  pendingOps: number;
  lastSyncedAt: string | null;
  lastPullAt: string | null;
  lastError: string | null;
  lastConflicts: number;
  message: string;
  apiReachable: boolean;
};

type Listener = (s: SyncStatus) => void;

const listeners = new Set<Listener>();
let outboxCache: SyncOp[] | null = null;
let outboxHydrated = false;
/** Ops enqueued while desktop SQLite hydrate is in flight — merged at the end. */
let hydrateBuffer: SyncOp[] = [];
let hydrateInFlight: Promise<SyncOp[]> | null = null;
let flushing = false;
let users = 0;
let stopSync: (() => void) | null = null;

let status: SyncStatus = {
  state: "offline",
  pendingOps: 0,
  lastSyncedAt: null,
  lastPullAt: null,
  lastError: null,
  lastConflicts: 0,
  message: "Starting sync…",
  apiReachable: false,
};

function apiBase(): string {
  if (typeof window !== "undefined" && window.CLINICAL_OS_API_URL) {
    return String(window.CLINICAL_OS_API_URL).replace(/\/$/, "");
  }
  if (import.meta.env.DEV) return "/api";
  if (import.meta.env.VITE_API_URL) {
    return String(import.meta.env.VITE_API_URL).replace(/\/$/, "");
  }
  return "http://127.0.0.1:3001";
}

function hasDesktopDb() {
  return !!(window.clinicalOSDesktop && window.clinicalOSDesktop.localDbGetOutbox);
}

function uuid() {
  return crypto.randomUUID?.() || `op-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadOutbox(): SyncOp[] {
  if (outboxCache) return outboxCache.slice();
  try {
    return JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]") as SyncOp[];
  } catch {
    return [];
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage full */
  }
}

function saveOutbox(items: SyncOp[]) {
  outboxCache = items.slice();
  store(OUTBOX_KEY, JSON.stringify(items));
  // Before hydrate the desktop copy may hold ops not read yet: hydrate saves the merged list.
  if (hasDesktopDb() && outboxHydrated) {
    void window.clinicalOSDesktop!.localDbSetOutbox(
      items.map((op) => ({
        id: op.id,
        payload: JSON.stringify(op),
        createdAt: op.createdAt,
      }))
    );
  }
}

function mergeOutboxById(...lists: SyncOp[][]): SyncOp[] {
  const byId = new Map<string, SyncOp>();
  for (const list of lists) {
    for (const op of list) {
      const prev = byId.get(op.id);
      if (!prev || String(op.createdAt) >= String(prev.createdAt)) byId.set(op.id, op);
    }
  }
  return [...byId.values()].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

async function hydrateOutbox(): Promise<SyncOp[]> {
  if (outboxHydrated) return loadOutbox();
  if (hydrateInFlight) return hydrateInFlight;

  hydrateInFlight = (async () => {
    const before = loadOutbox();
    let fromDesktop: SyncOp[] = [];
    if (hasDesktopDb()) {
      try {
        const rows = await window.clinicalOSDesktop!.localDbGetOutbox();
        fromDesktop = (rows || []).map((r) => {
          try {
            return JSON.parse(r.payload) as SyncOp;
          } catch {
            return {
              id: r.id,
              type: "unknown",
              payload: { raw: r.payload },
              createdAt: r.createdAt,
            };
          }
        });
      } catch (err) {
        console.warn("Outbox hydrate failed", err);
      }
    }
    // Re-read live cache + hydrateBuffer after the async gap so enqueues are not lost.
    const all = mergeOutboxById(fromDesktop, before, loadOutbox(), hydrateBuffer);
    // A draft changed before the desktop copy was read replaces that copy's older op.
    const early = hydrateBuffer.filter(isDraftOp);
    const earlyIds = new Set(early.map((op) => op.id));
    const merged = claimOps(early.length ? withDraftOps(all.filter((op) => !earlyIds.has(op.id)), early) : all, signedInDoctor());
    hydrateBuffer = [];
    outboxHydrated = true;
    hydrateInFlight = null;
    saveOutbox(merged);
    return merged.slice();
  })();

  return hydrateInFlight;
}

const signedInDoctor = () => getSession()?.doctor?.id;

/** The signed-in doctor's waiting ops. Another doctor's stay in the outbox until they sign in. */
const myOps = () => opsFor(loadOutbox(), signedInDoctor());

/** Each doctor has their own cursor and conflict notes on a shared computer. */
const mine = (key: string) => `${key}.${signedInDoctor() || "none"}`;

function loadMeta(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(mine(META_KEY)) || "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
}

function saveMeta(meta: Record<string, unknown>) {
  const key = mine(META_KEY);
  store(key, JSON.stringify(meta));
  void window.clinicalOSDesktop?.localDbSet?.(key, JSON.stringify(meta));
}

async function hydrateMeta() {
  const key = mine(META_KEY);
  if (window.clinicalOSDesktop?.localDbGet) {
    try {
      const raw = await window.clinicalOSDesktop.localDbGet(key);
      if (raw) store(key, raw);
    } catch {
      /* ignore */
    }
  }
  return loadMeta();
}

function loadConflicts(): Array<Record<string, unknown>> {
  try {
    return JSON.parse(localStorage.getItem(mine(CONFLICTS_KEY)) || "[]") as Array<
      Record<string, unknown>
    >;
  } catch {
    return [];
  }
}

function saveConflicts(rows: Array<Record<string, unknown>>) {
  const trimmed = rows.slice(0, 40);
  const key = mine(CONFLICTS_KEY);
  store(key, JSON.stringify(trimmed));
  void window.clinicalOSDesktop?.localDbSet?.(key, JSON.stringify(trimmed));
}

function rememberConflicts(rows: Array<Record<string, unknown>>) {
  if (!rows.length) return;
  saveConflicts([
    ...rows.map((c) => ({ ...c, seenAt: new Date().toISOString() })),
    ...loadConflicts(),
  ]);
}

function emit() {
  status.pendingOps = myOps().length;
  const meta = loadMeta();
  status.lastSyncedAt = typeof meta.lastSyncedAt === "string" ? meta.lastSyncedAt : null;
  status.lastPullAt = typeof meta.lastPullAt === "string" ? meta.lastPullAt : null;
  status.lastConflicts = loadConflicts().filter(
    (c) => c.resolution === "server_wins" || c.resolution === "dead_letter"
  ).length;
  listeners.forEach((fn) => {
    try {
      fn({ ...status });
    } catch {
      /* ignore */
    }
  });
  void window.clinicalOSDesktop?.reportSyncStatus?.({
    state: status.state,
    pendingOps: status.pendingOps,
    lastSyncedAt: status.lastSyncedAt,
    message: status.message,
  });
}

export function getStatus(): SyncStatus {
  status.pendingOps = myOps().length;
  return { ...status };
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  fn(getStatus());
  return () => listeners.delete(fn);
}

/** True when this prescription is still waiting in the outbox to reach the server. */
export function pendingPrescriptionSign(id: string): boolean {
  if (!id) return false;
  return loadOutbox().some((op) => op.type === "prescription.sign" && String(op.payload?.id || "") === id);
}

keepWaitingRx((id) => myOps().some((op) => op.type === "prescription.sign" && String(op.payload?.id || "") === id));

type DraftAckRow = { opId: string; id: string; version: string; applied: boolean };
type DraftPageBody = { rev: number; hasMore: boolean; serverTime: string; drafts: unknown[] };

/** Prescription drafts ride along with every sync round (doctorData/drafts.ts). */
export type DraftSync = {
  doctorId: string;
  /** This device's clock, corrected to the server's. */
  now(): number;
  prepare(offline: boolean): void;
  ack(acks: { version: string; applied: boolean; serverId: string }[], refused: string[]): void;
  ticket(): { since: number; epoch: number };
  receive(page: DraftPageBody, ticket: { since: number; epoch: number }): Promise<boolean>;
  pull(): Promise<void>;
  dropPatients(ids: string[]): void;
};

let draftSync: DraftSync | null = null;

export function attachDraftSync(s: DraftSync) {
  draftSync = s;
}

const drafts = () => (draftSync && draftSync.doctorId === signedInDoctor() ? draftSync : null);

/** Queues draft changes for `doctorId`, one waiting op per draft. */
export function enqueueDrafts(doctorId: string, list: { type: string; payload: Record<string, unknown> }[]) {
  const now = new Date().toISOString();
  const ops = list.map(({ type, payload }): SyncOp => ({ id: uuid(), type, payload, createdAt: now, attempts: 0, doctorId }));
  if (!outboxHydrated || hydrateInFlight) hydrateBuffer.push(...ops);
  saveOutbox(withDraftOps(loadOutbox(), ops));
  emit();
  if (outboxHydrated && status.apiReachable && getToken() && !flushing) void flush();
  else if (!outboxHydrated && hasDesktopDb()) void hydrateOutbox();
}

export function queuedDraft(doctorId: string, id: string): string | undefined {
  const op = opsFor(loadOutbox(), doctorId).find((o) => isDraftOp(o) && o.payload.id === id);
  return op ? String(op.payload.version) : undefined;
}

export const syncOnline = () => status.apiReachable && status.state !== "offline";

const wireOp = ({ id, type, payload, createdAt }: SyncOp) => ({
  id,
  type,
  payload: isDraftOp({ type }) && drafts() ? { ...payload, sentAt: new Date(drafts()!.now()).toISOString() } : payload,
  createdAt,
});

function settleDrafts(items: SyncOp[], rows: DraftAckRow[] | undefined, acked: Set<string>, dead: SyncOp[]) {
  const s = drafts();
  if (!s) return;
  const byOp = new Map((rows || []).map((r) => [r.opId, r]));
  const acks = items
    .filter((op) => isDraftOp(op) && acked.has(op.id))
    .map((op) => {
      const r = byOp.get(op.id);
      return { version: String(op.payload.version), applied: r ? r.applied : true, serverId: r?.id ?? String(op.payload.id) };
    });
  s.ack(acks, dead.filter(isDraftOp).map((op) => String(op.payload.version)));
}

/** Sync push is off but prescribing is on: drafts still go out, on their own route. */
async function pushDraftsAlone() {
  const s = drafts();
  if (!s || getOrgPublicCached().features.prescriptionSign === false) return;
  const items = pushBatch(myOps().filter(isDraftOp), 50);
  if (items.length) {
    try {
      const res = await authFetch(`${apiBase()}/doctors/me/drafts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ops: items.map((op) => ({ id: op.id, type: op.type, payload: wireOp(op).payload })) }),
      });
      if (res.ok) {
        const body = (await res.json()) as { ackedIds: string[]; errors: { id: string; message: string }[]; drafts: DraftAckRow[] };
        const acked = new Set(body.ackedIds);
        const failed = new Map(body.errors.map((e) => [e.id, e.message]));
        const after = afterPush(loadOutbox(), new Set(items.map((op) => op.id)), acked, failed, 1);
        saveOutbox(after.remaining);
        if (drafts() === s) settleDrafts(items, body.drafts, acked, after.dead);
      }
    } catch {
      /* tried again next round */
    }
  }
  await s.pull();
}

/** The page is closing: send waiting drafts in a request that outlives it. They stay queued until confirmed. */
export function sendDraftsOnExit() {
  const token = getToken();
  if (!token || !status.apiReachable || getOrgPublicCached().features.syncPush === false) return;
  const ops = myOps().filter(isDraftOp).map(wireOp);
  if (!ops.length) return;
  const body = JSON.stringify({ ops });
  if (new Blob([body]).size > 60_000) return;
  void fetch(`${apiBase()}/sync/push`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body,
  }).catch(() => undefined);
}

/** Waits for a running sync round, then runs one more. */
export async function flushNow() {
  for (let i = 0; i < 40 && flushing; i += 1) await new Promise((r) => setTimeout(r, 100));
  return flush();
}

export function enqueue(type: string, payload: Record<string, unknown>): string {
  return enqueueMany([{ type, payload }])[0];
}

/** Queues several ops at once, so they go out in one push. */
export function enqueueMany(list: { type: string; payload: Record<string, unknown> }[]): string[] {
  const now = new Date().toISOString();
  const doctorId = signedInDoctor();
  const ops = list.map(
    ({ type, payload }): SyncOp => ({
      id: uuid(),
      type,
      payload: { ...payload, updatedAt: payload.updatedAt || now },
      createdAt: now,
      attempts: 0,
      ...(doctorId ? { doctorId } : {}),
    })
  );
  // While desktop hydrate is async, buffer so the merge pass cannot drop this op.
  if (!outboxHydrated || hydrateInFlight) {
    hydrateBuffer.push(...ops);
  }
  saveOutbox([...loadOutbox(), ...ops]);
  const waiting = myOps().length;
  status.message =
    status.state === "online"
      ? `Queued ${waiting} pending — syncing…`
      : `Offline · ${waiting} pending`;
  emit();
  if (outboxHydrated && status.apiReachable && getToken()) void flush();
  else if (!outboxHydrated) void hydrateOutbox().then(() => {
    if (status.apiReachable && getToken()) void flush();
  });
  return ops.map((op) => op.id);
}

export function isAuthError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || "");
  return /session expired|sync auth expired|unauthorized|401/i.test(msg);
}

export function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  if (isAuthError(err)) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const e = err as { name?: string; message?: string };
  const msg = String(e.message || err);
  return (
    e.name === "TypeError" ||
    e.name === "AbortError" ||
    /failed to fetch|networkerror|network request failed|load failed|aborted|timeout|offline/i.test(
      msg
    )
  );
}

async function probe(): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    status.apiReachable = false;
    return false;
  }
  try {
    const res = await fetch(`${apiBase()}/health`, { signal: AbortSignal.timeout(2500) });
    status.apiReachable = res.ok;
    return res.ok;
  } catch {
    status.apiReachable = false;
    return false;
  }
}

async function pull(depth = 0): Promise<{
  pulled: boolean;
  reason?: string;
  error?: string;
  merged?: number;
  cursor?: string;
}> {
  if (!(await probe())) {
    status.state = "offline";
    status.message = `Offline · ${myOps().length} pending`;
    emit();
    return { pulled: false, reason: "offline" };
  }
  if (!getToken()) return { pulled: false, reason: "no-token" };

  status.state = "syncing";
  status.message = "Pulling server changes…";
  emit();

  const owner = signedInDoctor();
  await hydrateEhr();
  if (signedInDoctor() !== owner) return { pulled: false, reason: "other-doctor" };
  const meta = loadMeta();
  // The local copy was cleared: start over instead of carrying on from the old cursor.
  const since = hasEhr() ? String(meta.pullCursor || meta.lastPullAt || "") : "";
  const ds = drafts();
  const ticket = ds?.ticket();
  const qs = (since ? `?since=${encodeURIComponent(since)}&take=100` : "?take=100") + (ticket ? `&draftsSince=${ticket.since}` : "");

  try {
    const res = await authFetch(`${apiBase()}/sync/pull${qs}`);
    if (res.status === 401) {
      if (getToken() && signedInDoctor() !== owner) return { pulled: false, reason: "other-doctor" };
      clearAuth();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("cos:auth-expired"));
      }
      throw new Error("Sync auth expired — sign in again");
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || "Sync pull failed");
    }
    const body = (await res.json()) as {
      cursor?: string;
      serverTime?: string;
      hasMore?: boolean;
      patients?: Array<Record<string, unknown>>;
      prescriptions?: Array<Record<string, unknown>>;
      queue?: Array<Record<string, unknown>>;
      conflicts?: Array<Record<string, unknown>>;
      drafts?: DraftPageBody;
    };

    const pendingKeys = new Set<string>();
    loadOutbox().forEach((op) => {
      const p = op.payload || {};
      if (op.type === "patient.upsert" && p.id) pendingKeys.add(`patient:${p.id}`);
      if (op.type === "queue.upsert" && p.id) pendingKeys.add(`queue:${p.id}`);
      if (op.type === "prescription.sign" && p.id) pendingKeys.add(`rx:${p.id}`);
    });

    // Another doctor signed in meanwhile: this answer is not theirs to keep.
    if (signedInDoctor() !== owner) return { pulled: false, reason: "other-doctor" };
    const applied = applyPullToEhr(body, pendingKeys);
    if (ds && ticket && body.drafts) {
      const gone = (body.patients || []).filter((p) => p.deletedAt).map((p) => String(p.id));
      if (gone.length) ds.dropPatients(gone);
      const used = await ds.receive(body.drafts, ticket);
      if (!used || body.drafts.hasMore || ds.ticket().since !== body.drafts.rev) await ds.pull();
      if (signedInDoctor() !== owner) return { pulled: false, reason: "other-doctor" };
    }
    if (body.conflicts?.length) rememberConflicts(body.conflicts);
    if (applied.conflicts.length) rememberConflicts(applied.conflicts);

    const merged = applied.merged;
    const now = body.cursor || body.serverTime || new Date().toISOString();
    saveMeta({
      ...meta,
      lastPullAt: now,
      pullCursor: now,
      lastPullMerged: merged,
      lastPullSkipped: applied.skippedPending,
    });
    status.lastPullAt = now;
    status.state = "online";
    status.message =
      merged || applied.skippedPending
        ? `Online · pulled ${merged} (skipped ${applied.skippedPending} pending)`
        : "Online · synced";
    status.lastError = null;
    emit();
    if (body.hasMore && depth < 5) {
      const again = await pull(depth + 1);
      return {
        pulled: true,
        merged: merged + (again.merged || 0),
        cursor: again.cursor || now,
      };
    }
    return { pulled: true, merged, cursor: now };
  } catch (err) {
    status.lastError = err instanceof Error ? err.message : String(err);
    status.state = status.apiReachable ? "online" : "offline";
    status.message = `Pull failed · ${status.lastError}`;
    emit();
    return { pulled: false, error: status.lastError ?? undefined };
  }
}

type FlushResult = {
  flushed: number;
  remaining: number;
  deferred?: boolean;
  error?: string;
  conflicts?: unknown[];
  pull?: Awaited<ReturnType<typeof pull>>;
  more?: boolean;
};

export async function flush(): Promise<FlushResult> {
  const result = await flushOnce();
  // A long outbox goes out in several pushes.
  if (!result.more) return result;
  const next = await flush();
  return { ...next, flushed: result.flushed + next.flushed };
}

async function flushOnce(): Promise<FlushResult> {
  if (flushing) {
    return { flushed: 0, remaining: myOps().length, deferred: true };
  }
  flushing = true;
  try {
    await hydrateOutbox();
    await hydrateMeta();
    await dropSharedEhr();
    const owner = signedInDoctor();
    drafts()?.prepare(!status.apiReachable);
    const waiting = myOps();
    const items = pushBatch(waiting);

    if (!items.length) {
      const pullResult = await pull();
      if (!status.lastError && pullResult.pulled) {
        status.state = "online";
        status.message = status.message || "Online · synced";
      }
      emit();
      return { flushed: 0, remaining: 0, pull: pullResult };
    }

    if (!(await probe())) {
      status.state = "offline";
      status.message = `Offline · ${items.length} pending`;
      emit();
      return { flushed: 0, remaining: items.length };
    }

    if (!getToken()) {
      status.state = "online";
      status.message = `Online · ${items.length} pending (sign in to sync)`;
      status.lastError = "JWT required for sync push";
      emit();
      return { flushed: 0, remaining: items.length, error: status.lastError ?? undefined };
    }

    // Another doctor signed in while we waited: these ops are not theirs to send.
    if (signedInDoctor() !== owner) return { flushed: 0, remaining: myOps().length, deferred: true };

    if (getOrgPublicCached().features.syncPush === false) {
      await pushDraftsAlone();
      status.state = "online";
      status.message = `Online · push locked · ${items.length} pending`;
      status.lastError = "Sync push locked by Super Admin";
      emit();
      return { flushed: 0, remaining: items.length, error: status.lastError ?? undefined };
    }

    status.state = "syncing";
    status.message = `Syncing ${items.length} op(s)…`;
    emit();

    // Server DTO only needs id/type/payload/createdAt — strip local retry fields.
    const wireOps = items.map(wireOp);

    const res = await authFetch(`${apiBase()}/sync/push`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ops: wireOps }),
    });
    if (res.status === 401) {
      if (getToken() && signedInDoctor() !== owner) return { flushed: 0, remaining: myOps().length, deferred: true };
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("cos:auth-expired"));
      }
      throw new Error("Sync auth expired — sign in again");
    }
    if (res.status === 503) {
      await pushDraftsAlone();
      const err = await res.json().catch(() => ({ message: res.statusText }));
      status.state = "online";
      status.message = `Online · push locked · ${items.length} pending`;
      status.lastError = err.message || "Sync push locked";
      emit();
      return { flushed: 0, remaining: items.length, error: status.lastError ?? undefined };
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || "Sync push failed");
    }

    const body = (await res.json()) as {
      ackedIds?: string[];
      errors?: Array<{ id: string; message: string; held?: boolean }>;
      conflicts?: Array<Record<string, unknown>>;
      drafts?: DraftAckRow[];
      serverTime?: string;
    };
    const acked = new Set(body.ackedIds || []);
    const failedMap = new Map((body.errors || []).map((e) => [e.id, e.message]));

    // Read the outbox again: ops added while the push was running must stay.
    const held = new Set((body.errors || []).filter((e) => e.held).map((e) => e.id));
    const after = afterPush(loadOutbox(), new Set(items.map((op) => op.id)), acked, failedMap, MAX_ATTEMPTS, held);
    const dead = after.dead.map((op) => ({
      opId: op.id,
      type: op.type,
      reason: op.lastError || "Exceeded max sync attempts",
      resolution: "dead_letter",
    }));

    if (signedInDoctor() !== owner) {
      saveOutbox(after.remaining);
      return { flushed: acked.size, remaining: myOps().length, deferred: true };
    }
    if (dead.length) rememberConflicts(dead);
    if (body.conflicts?.length) rememberConflicts(body.conflicts);
    saveOutbox(after.remaining);
    settleDrafts(items, body.drafts, acked, after.dead);
    const remaining = myOps();

    const now = body.serverTime || new Date().toISOString();
    saveMeta({
      ...loadMeta(),
      lastSyncedAt: now,
      lastAckCount: acked.size,
      lastConflictCount: (body.conflicts || []).length,
    });
    status.lastSyncedAt = now;
    status.lastError = body.errors?.[0]?.message || null;
    status.state = "online";
    status.message = remaining.length
      ? `Online · ${remaining.length} pending (retry)`
      : body.conflicts?.length
        ? `Online · synced (${body.conflicts.length} conflict note(s))`
        : "Online · synced";
    emit();

    // Go on only when this whole push landed, so later ops never overtake earlier ones.
    const sent = new Set(items.map((op) => op.id));
    const lateDrafts = remaining.some((op) => isDraftOp(op) && !sent.has(op.id));
    if ((waiting.length > items.length || lateDrafts) && acked.size === items.length) {
      return { flushed: acked.size, remaining: remaining.length, more: true };
    }

    const pullResult = await pull();
    return {
      flushed: acked.size,
      remaining: remaining.length,
      conflicts: body.conflicts || [],
      pull: pullResult,
    };
  } catch (err) {
    const items = myOps();
    const msg = err instanceof Error ? err.message : String(err);
    status.lastError = msg;
    if (isAuthError(err)) {
      status.state = "online";
      status.message = `Sign in required · ${items.length} pending`;
    } else if (isNetworkError(err)) {
      status.state = "offline";
      status.message = `Offline · ${items.length} pending`;
    } else {
      status.state = "error";
      status.message = `Sync failed · ${items.length} pending`;
    }
    recordError({
      source: "sync",
      message: status.lastError,
      method: "POST",
      path: "/sync/push",
    });
    emit();
    return { flushed: 0, remaining: items.length, error: status.lastError ?? undefined };
  } finally {
    flushing = false;
  }
}

export function listConflicts(): Array<Record<string, unknown>> {
  return loadConflicts();
}

export function clearConflicts() {
  saveConflicts([]);
  emit();
}

export function acknowledgeConflict(opId: string) {
  saveConflicts(loadConflicts().filter((c) => String(c.opId || c.entityId) !== opId));
  emit();
}

export function labelForChip(s?: SyncStatus): string {
  const st = s || getStatus();
  if (st.state === "syncing") return `Saving… · ${st.pendingOps}`;
  if (st.state === "online" && st.pendingOps === 0) {
    return st.lastConflicts
      ? `Online · ${st.lastConflicts} need review`
      : "Online · all saved";
  }
  if (st.state === "online") return `Online · ${st.pendingOps} waiting to sync`;
  return st.pendingOps ? `Offline · ${st.pendingOps} waiting to sync` : "Offline";
}

export function start(intervalMs = 8000): () => void {
  users += 1;
  if (!stopSync) {
    // Await hydrate before first flush so SQLite cannot race past in-memory enqueue.
    void Promise.all([hydrateOutbox(), hydrateMeta()]).then(() => flush());
    const intervalId = window.setInterval(() => {
      if (!outboxHydrated) return;
      void flush();
    }, intervalMs);
    const onOnline = () => void flush();
    const onOffline = () => {
      status.state = "offline";
      status.apiReachable = false;
      status.message = `Offline · ${myOps().length} pending`;
      emit();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    stopSync = () => {
      window.clearInterval(intervalId);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    users -= 1;
    if (users > 0) return;
    stopSync?.();
    stopSync = null;
  };
}
