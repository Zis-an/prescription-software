/**
 * Local EHR cache for React doctor — merge target for sync pull.
 * One per doctor, so a shared computer keeps doctors apart. It is only a
 * copy: failing to store it never fails the save that came before.
 */

import { getSession, mapPatient, mapPrescription, mapQueueRow } from "../api/client";
import type { Patient, Prescription, QueueRow } from "../api/types";
import { linesOfOldCopy } from "../editor/visit/pastLine";
import { keepNewest, newestFirst } from "./ehrRules";

/** Shared by every doctor before each had their own. */
const SHARED_KEY = "clinicalos.react.ehr.v1";
const MAX_RX = 200;
const MAX_PATIENTS = 500;
const MAX_QUEUE = 200;

const ehrKey = () => {
  const id = getSession()?.doctor?.id;
  return id ? `${SHARED_KEY}.${id}` : "";
};

export type LocalEhr = {
  patients: Patient[];
  prescriptions: Prescription[];
  queue: QueueRow[];
  updatedAt: string;
};

function blank(): LocalEhr {
  return {
    patients: [],
    prescriptions: [],
    queue: [],
    updatedAt: "",
  };
}

/** The stored text as today's shape: a prescription kept by an earlier version has no `lines`. */
function parseEhr(raw: string): LocalEhr {
  const ehr = { ...blank(), ...JSON.parse(raw) } as LocalEhr;
  ehr.prescriptions = ehr.prescriptions.map((rx) => (Array.isArray(rx.lines) ? rx : { ...rx, lines: linesOfOldCopy(rx.medications) }));
  return ehr;
}

function read(key: string): LocalEhr {
  try {
    const raw = key ? localStorage.getItem(key) : null;
    return raw ? parseEhr(raw) : blank();
  } catch {
    return blank();
  }
}

export function loadEhr(): LocalEhr {
  return read(ehrKey());
}

/** True when this doctor has a copy here. Without one, the next pull starts over. */
export function hasEhr(): boolean {
  return !!loadEhr().updatedAt;
}

/** Prescriptions still in the outbox; the sync engine says which. */
let waiting: (id: string) => boolean = () => false;
export function keepWaitingRx(isWaiting: (id: string) => boolean) {
  waiting = isWaiting;
}

function trimmed(ehr: LocalEhr, share = 1): LocalEhr {
  return {
    ...ehr,
    prescriptions: keepNewest(ehr.prescriptions, Math.floor(MAX_RX * share), waiting),
    patients: ehr.patients.slice(0, Math.floor(MAX_PATIENTS * share)),
    queue: ehr.queue.slice(0, Math.floor(MAX_QUEUE * share)),
  };
}

/** Stores as much as fits: storage is small and shared with the outbox, which matters more. */
function store(key: string, ehr: LocalEhr): LocalEhr {
  for (const share of [1, 0.5, 0.25, 0]) {
    const fit = trimmed(ehr, share);
    try {
      localStorage.setItem(key, JSON.stringify(fit));
      return fit;
    } catch {
      /* full: try a smaller copy */
    }
  }
  return ehr;
}

export function saveEhr(ehr: LocalEhr) {
  const key = ehrKey();
  if (!key) return ehr;
  const next = store(key, { ...ehr, updatedAt: new Date().toISOString() });
  void window.clinicalOSDesktop?.localDbSet?.(key, JSON.stringify(next));
  return next;
}

/** Drops the old shared copy. This doctor's unsent prescriptions move to their own. */
export async function dropSharedEhr() {
  const key = ehrKey();
  if (!key) return;
  let shared = read(SHARED_KEY);
  try {
    const raw = await window.clinicalOSDesktop?.localDbGet?.(SHARED_KEY);
    if (raw) {
      shared = { ...shared, prescriptions: [...shared.prescriptions, ...parseEhr(raw).prescriptions] };
      void window.clinicalOSDesktop?.localDbDelete?.(SHARED_KEY);
    }
    localStorage.removeItem(SHARED_KEY);
  } catch {
    /* ignore */
  }
  const mine = shared.prescriptions.filter((r) => waiting(r.id));
  if (!mine.length) return;
  const ehr = read(key);
  const have = new Set(ehr.prescriptions.map((r) => r.id));
  const add = mine.filter((r) => !have.has(r.id) && have.add(r.id));
  if (add.length) saveEhr({ ...ehr, prescriptions: [...add, ...ehr.prescriptions] });
}

export async function hydrateEhr(): Promise<LocalEhr> {
  const key = ehrKey();
  const local = read(key);
  if (key && window.clinicalOSDesktop?.localDbGet) {
    try {
      const raw = await window.clinicalOSDesktop.localDbGet(key);
      if (raw) {
        const desktop = parseEhr(raw);
        const localMs = stampMs(local.updatedAt);
        const deskMs = stampMs(desktop.updatedAt);
        // Keep whichever store is newer — never clobber fresher localStorage.
        if (deskMs > localMs) return store(key, desktop);
        if (localMs > deskMs) void window.clinicalOSDesktop.localDbSet?.(key, JSON.stringify(local));
      }
    } catch {
      /* ignore */
    }
  }
  return local;
}

function stampMs(value: unknown) {
  if (!value) return 0;
  const t = new Date(String(value)).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export type MergeResult = {
  merged: number;
  skippedPending: number;
  conflicts: Array<Record<string, unknown>>;
};

/** Merge sync pull bundle into local EHR, skipping pending outbox entity keys. */
export function applyPullToEhr(
  bundle: {
    patients?: Array<Record<string, unknown>>;
    prescriptions?: Array<Record<string, unknown>>;
    queue?: Array<Record<string, unknown>>;
  },
  pendingKeys: Set<string>
): MergeResult {
  const ehr = loadEhr();
  let merged = 0;
  let skippedPending = 0;
  const conflicts: Array<Record<string, unknown>> = [];

  for (const sp of bundle.patients || []) {
    const id = String(sp.id);
    if (pendingKeys.has(`patient:${id}`)) {
      skippedPending += 1;
      continue;
    }
    ehr.patients = ehr.patients.filter((p) => p.id !== id);
    if (sp.deletedAt) {
      ehr.prescriptions = ehr.prescriptions.filter((r) => r.patientId !== id);
      ehr.queue = ehr.queue.filter((q) => q.patientId !== id);
    } else {
      ehr.patients.unshift(mapPatient(sp)!);
    }
    merged += 1;
  }

  for (const sr of bundle.prescriptions || []) {
    const id = String(sr.id);
    if (pendingKeys.has(`rx:${id}`)) {
      skippedPending += 1;
      continue;
    }
    const mapped = mapPrescription(sr);
    const idx = ehr.prescriptions.findIndex((r) => r.id === id);
    if (idx < 0) ehr.prescriptions.push(mapped);
    else ehr.prescriptions[idx] = { ...ehr.prescriptions[idx], ...mapped };
    merged += 1;
  }

  for (const sq of bundle.queue || []) {
    const id = String(sq.id || "");
    if (id && pendingKeys.has(`queue:${id}`)) {
      skippedPending += 1;
      continue;
    }
    const mapped = mapQueueRow(sq);
    ehr.queue = [mapped, ...ehr.queue.filter((q) => q.id !== id)];
    merged += 1;
  }

  saveEhr(ehr);
  return { merged, skippedPending, conflicts };
}

export function upsertLocalPatient(patient: Patient) {
  const ehr = loadEhr();
  const idx = ehr.patients.findIndex((p) => p.id === patient.id);
  if (idx < 0) ehr.patients.unshift(patient);
  else ehr.patients[idx] = { ...ehr.patients[idx], ...patient };
  saveEhr(ehr);
}

export function localPatient(id: string): Patient | null {
  const ehr = loadEhr();
  return ehr.patients.find((p) => p.id === id) ?? ehr.queue.find((q) => q.patientId === id && q.patient)?.patient ?? null;
}

export function upsertLocalRx(rx: Prescription) {
  const ehr = loadEhr();
  ehr.prescriptions = [rx, ...ehr.prescriptions.filter((r) => r.id !== rx.id)];
  saveEhr(ehr);
}

/** Earlier signed copy, after the doctor saves a change. */
export function markLocalRxSuperseded(id: string) {
  const ehr = loadEhr();
  const idx = ehr.prescriptions.findIndex((r) => r.id === id);
  if (idx < 0) return;
  ehr.prescriptions[idx] = { ...ehr.prescriptions[idx], status: "superseded" };
  saveEhr(ehr);
}

export function localRxForPatient(patientId: string): Prescription[] {
  return newestFirst(loadEhr().prescriptions.filter((r) => r.patientId === patientId));
}
