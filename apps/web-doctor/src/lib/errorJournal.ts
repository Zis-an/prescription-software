/** Ring buffer of recent API / sync failures for Support diagnostics. */

export type JournalEntry = {
  at: string;
  source: string;
  message: string;
  method?: string;
  path?: string;
  status?: number;
};

const KEY = "clinicalos.error.journal.v1";
const MAX = 20;

function load(): JournalEntry[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]") as JournalEntry[];
  } catch {
    return [];
  }
}

function save(items: JournalEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX)));
  } catch {
    /* ignore */
  }
}

export function recordError(entry: Omit<JournalEntry, "at"> & { at?: string }) {
  const next: JournalEntry = {
    at: entry.at || new Date().toISOString(),
    source: entry.source,
    message: String(entry.message || "").slice(0, 500),
    method: entry.method,
    path: entry.path,
    status: entry.status,
  };
  if (!next.message) return;
  const items = load().filter((e) => e.message !== next.message || e.path !== next.path);
  items.unshift(next);
  save(items);
}

export function listErrors(limit = 8): JournalEntry[] {
  return load().slice(0, limit);
}

export function clearErrors() {
  save([]);
}

/** Client-side observations Support can send to the diagnose API. */
export function collectClientFindings(syncMessage?: string): string[] {
  const findings: string[] = [];
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    findings.push("This PC reports offline (no network)");
  }
  if (syncMessage) findings.push(`Sync status: ${syncMessage}`);
  if (typeof window !== "undefined" && window.CLINICAL_OS_API_URL) {
    findings.push(`API base: ${window.CLINICAL_OS_API_URL}`);
  }
  if (typeof window !== "undefined" && window.clinicalOSDesktop) {
    findings.push("Running inside Clinical OS desktop");
  }
  for (const e of listErrors(5)) {
    const verb = e.method ? `${e.method} ` : "";
    const path = e.path ? `${e.path} ` : "";
    const status = e.status ? `(HTTP ${e.status}) ` : "";
    findings.push(`Recent failure: ${verb}${path}${status}${e.message}`);
  }
  return findings;
}
