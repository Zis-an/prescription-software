/**
 * Unfinished prescriptions (O-05). What the doctor writes is kept on this
 * device at once (IndexedDB, and the desktop app's SQLite), then shared with
 * their other devices through the sync outbox. Drafts last 14 days.
 */

import { getSession, mapPatient, request } from "../api/client";
import { attachDraftSync, enqueueDrafts, flushNow, queuedDraft, sendDraftsOnExit, syncOnline } from "../sync/engine";
import { idbOk, openDoctorDb, reqDone, txDone } from "./db";
import { DraftStore, newerRecord, upgradeRecord, type Draft, type DraftPage, type DraftRecord } from "./draftStore";

export type { Draft, DraftChange } from "./draftStore";
export { DRAFT_DAYS, DraftStore, sameContent } from "./draftStore";

type Stored = { records: DraftRecord[]; rev: number };

const stores = new Map<string, DraftStore>();
const beforeExit = new Set<() => void>();

const backupKey = (doctorId: string) => `clinicalos.drafts.v1.${doctorId}`;
const journalKey = (doctorId: string) => `cos.rx.draftJournal.${doctorId}`;

async function idbLoad(doctorId: string): Promise<Stored | null> {
  if (!idbOk()) return null;
  try {
    const db = await openDoctorDb(doctorId);
    const tx = db.transaction(["drafts", "meta"], "readonly");
    const [records, meta] = await Promise.all([
      reqDone<DraftRecord[]>(tx.objectStore("drafts").getAll()),
      reqDone<{ rev: number } | undefined>(tx.objectStore("meta").get("drafts")),
    ]);
    return { records, rev: meta?.rev ?? 0 };
  } catch {
    return null;
  }
}

async function idbSave(doctorId: string, put: DraftRecord[], remove: string[], rev: number): Promise<boolean> {
  if (!idbOk()) return false;
  try {
    const db = await openDoctorDb(doctorId);
    const tx = db.transaction(["drafts", "meta"], "readwrite");
    const store = tx.objectStore("drafts");
    for (const r of put) store.put(r);
    for (const id of remove) store.delete(id);
    tx.objectStore("meta").put({ name: "drafts", rev });
    await txDone(tx);
    return true;
  } catch (e) {
    console.warn("Could not keep the draft", e);
    return false;
  }
}

const desktop = () => (typeof window !== "undefined" && window.clinicalOSDesktop?.localDbSet ? window.clinicalOSDesktop : null);

async function backupLoad(doctorId: string): Promise<Stored | null> {
  try {
    const raw = await desktop()?.localDbGet(backupKey(doctorId));
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

function create(doctorId: string): DraftStore {
  let mirror = new Map<string, DraftRecord>();
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(`cos-drafts-${doctorId}`) : null;

  const store: DraftStore = new DraftStore({
    async load() {
      const [local, backup] = await Promise.all([idbLoad(doctorId), backupLoad(doctorId)]);
      const merged = new Map<string, DraftRecord>();
      for (const r of local?.records ?? []) merged.set(r.id, upgradeRecord(r));
      const restore: DraftRecord[] = [];
      for (const b of backup?.records ?? []) {
        const have = merged.get(b.id);
        // The browser copy is the main one; the backup fills in what it lost.
        if (have ? newerRecord(have, b) === b && have.version !== b.version : !local?.rev || b.dirty) {
          merged.set(b.id, b);
          restore.push(b);
        }
      }
      const rev = local?.rev || backup?.rev || 0;
      if (restore.length && local) await idbSave(doctorId, restore, [], rev);
      mirror = merged;
      return { records: [...merged.values()], rev };
    },
    async save(put, remove, rev) {
      for (const r of put) mirror.set(r.id, r);
      for (const id of remove) mirror.delete(id);
      const ok = await idbSave(doctorId, put, remove, rev);
      if (ok && (put.length || remove.length)) channel?.postMessage(1);
      const db = desktop();
      if (!db) return ok;
      try {
        await db.localDbSet(backupKey(doctorId), JSON.stringify({ records: [...mirror.values()], rev }));
        return true;
      } catch {
        return ok;
      }
    },
    journal: {
      read() {
        try {
          return JSON.parse(localStorage.getItem(journalKey(doctorId)) || "[]") as DraftRecord[];
        } catch {
          return [];
        }
      },
      write(records) {
        try {
          if (records.length) localStorage.setItem(journalKey(doctorId), JSON.stringify(records));
          else localStorage.removeItem(journalKey(doctorId));
        } catch {
          /* storage full: IndexedDB still has it */
        }
      },
    },
    send: (ops) => enqueueDrafts(doctorId, ops),
    queued: (id) => queuedDraft(doctorId, id),
    fetch: async (since) => mapPage(await request<DraftPage>(`/doctors/me/drafts?since=${since}`, { signal: AbortSignal.timeout(8000) })),
    online: syncOnline,
  });
  if (channel) channel.onmessage = () => void store.reload();
  return store;
}

function mapPage(page: DraftPage): DraftPage {
  return {
    ...page,
    drafts: page.drafts.map((d) => (d.patient ? { ...d, patient: mapPatient(d.patient as unknown as Record<string, unknown>)! } : d)),
  };
}

/** This doctor's drafts. Call `ready()` before reading. */
export function draftStore(doctorId: string): DraftStore {
  let s = stores.get(doctorId);
  if (!s) {
    s = create(doctorId);
    stores.set(doctorId, s);
  }
  return s;
}

/** Loads this doctor's drafts, drops expired ones, and joins the sync rounds. */
export async function startDrafts(doctorId: string) {
  if (!doctorId || doctorId === "anon") return;
  const s = draftStore(doctorId);
  await s.ready();
  if (getSession()?.doctor?.id !== doctorId) return;
  attachDraftSync({
    doctorId,
    now: () => s.now(),
    prepare: (offline) => s.prepare(offline),
    ack: (acks, refused) => s.ack(acks, refused),
    ticket: () => s.ticket(),
    receive: (page, t) => s.receive(mapPage(page as DraftPage), t),
    pull: () => s.pull(),
    dropPatients: (ids) => s.dropPatients(ids),
  });
  s.upload();
  void s.pull();
}

const within = (p: Promise<unknown>, ms: number) =>
  Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);

/** Fetches other devices' drafts, waiting no longer than `ms`. */
export async function refreshDrafts(doctorId: string, ms = 1500) {
  if (navigator.onLine === false) return;
  await within(draftStore(doctorId).pull(), ms);
}

export async function listDrafts(doctorId: string): Promise<Draft[]> {
  const s = draftStore(doctorId);
  await s.ready();
  return s.list();
}

export async function latestDraft(doctorId: string, patientId: string): Promise<Draft | null> {
  return (await listDrafts(doctorId)).find((d) => d.patient.id === patientId) ?? null;
}

/** Runs `fn` before drafts are sent off when the page closes or the doctor signs out. */
export function onDraftsExit(fn: () => void) {
  beforeExit.add(fn);
  return () => void beforeExit.delete(fn);
}

function collect() {
  beforeExit.forEach((fn) => fn());
  const id = getSession()?.doctor?.id;
  const s = id ? stores.get(id) : undefined;
  s?.upload();
  return s;
}

/** Before signing out: give unsent drafts a moment to reach the server. */
export async function sendDraftsBeforeSignOut() {
  const s = collect();
  if (s?.waiting && syncOnline()) await within(flushNow(), 3000);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    collect();
    sendDraftsOnExit();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") collect();
    else {
      const id = getSession()?.doctor?.id;
      if (id && stores.has(id)) void refreshDrafts(id);
    }
  });
}
