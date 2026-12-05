import type { RxLineDraft } from "../api/types";

const PREFS_KEY = "clinicalos.doctor.prefs.v1";

export type DoctorPrefs = {
  favorites: string[];
  recent: string[];
  lastUsed: Record<
    string,
    { dose?: string; frequency?: string; durationDays?: number; instruction?: string }
  >;
  complaints: string[];
  diagnoses: string[];
};

function defaults(): DoctorPrefs {
  return {
    favorites: [],
    recent: [],
    lastUsed: {},
    complaints: [],
    diagnoses: [],
  };
}

export function loadPrefs(): DoctorPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults();
    const parsed = JSON.parse(raw) as Partial<DoctorPrefs>;
    return {
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      recent: Array.isArray(parsed.recent) ? parsed.recent : [],
      lastUsed: parsed.lastUsed && typeof parsed.lastUsed === "object" ? parsed.lastUsed : {},
      complaints: Array.isArray(parsed.complaints) ? parsed.complaints : [],
      diagnoses: Array.isArray(parsed.diagnoses) ? parsed.diagnoses : [],
    };
  } catch {
    return defaults();
  }
}

function savePrefs(prefs: DoctorPrefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export function toggleFavorite(medicineId: string): boolean {
  const prefs = loadPrefs();
  const idx = prefs.favorites.indexOf(medicineId);
  if (idx >= 0) prefs.favorites.splice(idx, 1);
  else {
    prefs.favorites.unshift(medicineId);
    prefs.favorites = prefs.favorites.slice(0, 20);
  }
  savePrefs(prefs);
  return prefs.favorites.includes(medicineId);
}

export function rememberRecent(medicineId: string) {
  const prefs = loadPrefs();
  prefs.recent = [medicineId, ...prefs.recent.filter((id) => id !== medicineId)].slice(0, 12);
  savePrefs(prefs);
}

export function rememberLastUsed(medicineId: string, line: RxLineDraft) {
  if (!medicineId) return;
  const prefs = loadPrefs();
  prefs.lastUsed[medicineId] = {
    dose: line.dose,
    frequency: line.frequency,
    durationDays: line.durationDays,
    instruction: line.instruction,
  };
  savePrefs(prefs);
}

export function applyLastUsed(medicineId: string, line: RxLineDraft): RxLineDraft {
  const last = loadPrefs().lastUsed[medicineId];
  if (!last) return line;
  return {
    ...line,
    dose: last.dose || line.dose,
    frequency: last.frequency || line.frequency,
    durationDays: last.durationDays || line.durationDays,
    instruction: last.instruction || line.instruction,
  };
}

export function rememberPhrases(complaint: string, diagnosis: string) {
  const prefs = loadPrefs();
  const push = (list: string[], value: string) => {
    const v = value.trim();
    if (!v) return list;
    return [v, ...list.filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 40);
  };
  prefs.complaints = push(prefs.complaints, complaint);
  prefs.diagnoses = push(prefs.diagnoses, diagnosis);
  savePrefs(prefs);
}
