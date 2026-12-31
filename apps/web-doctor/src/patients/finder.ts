/**
 * Patient finder: the rules a doctor combines. Pure, see finder.test.ts.
 * The server checks and runs them (apps/api/src/patients/finder.ts); keep the two in step.
 */

export type FinderField = "dx" | "cc" | "rx" | "inv" | "result" | "allergy" | "condition" | "age" | "sex" | "blood" | "address" | "ref" | "chamber" | "seen" | "missed" | "dues" | "vaccine";
export type FinderRule = { field: FinderField; not?: true; text?: string; min?: number; max?: number; within?: number };
export type Finder = { any?: true; rules: FinderRule[] };
export type SavedSearch = { id: string; name: string; filter: Finder };

export const MAX_RULES = 10;

type FieldInfo = {
  label: string;
  group: "On your prescriptions" | "About the patient" | "Visits";
  /** The two ways to ask: as it is, and "not". */
  ask: [string, string];
  /** What is filled in: typed text, a number range, a choice, or only a time. */
  kind: "text" | "result" | "range" | "amount" | "pick" | "time";
  /** The time box: "any" may be left open, "must" may not. */
  time?: "any" | "must";
  hint?: string;
};

export const FIELDS: Record<FinderField, FieldInfo> = {
  dx: { label: "Diagnosis", group: "On your prescriptions", ask: ["includes", "does not include"], kind: "text", time: "any", hint: "Asthma, COPD" },
  cc: { label: "Complaint", group: "On your prescriptions", ask: ["includes", "does not include"], kind: "text", time: "any", hint: "Fever" },
  rx: { label: "Medicine", group: "On your prescriptions", ask: ["includes", "does not include"], kind: "text", time: "any", hint: "Brand or generic" },
  inv: { label: "Test advised", group: "On your prescriptions", ask: ["includes", "does not include"], kind: "text", time: "any", hint: "HbA1c" },
  result: { label: "Test result", group: "On your prescriptions", ask: ["is", "is not"], kind: "result", time: "any", hint: "HbA1c" },
  allergy: { label: "Allergy", group: "About the patient", ask: ["includes", "does not include"], kind: "text", hint: "Penicillin" },
  condition: { label: "Condition", group: "About the patient", ask: ["includes", "does not include"], kind: "text", hint: "Hypertension" },
  vaccine: { label: "Vaccine given", group: "About the patient", ask: ["includes", "does not include"], kind: "text", time: "any", hint: "Hepatitis B" },
  age: { label: "Age", group: "About the patient", ask: ["is", "is not"], kind: "range" },
  sex: { label: "Sex", group: "About the patient", ask: ["is", "is not"], kind: "pick" },
  blood: { label: "Blood group", group: "About the patient", ask: ["is", "is not"], kind: "pick" },
  address: { label: "Address", group: "About the patient", ask: ["includes", "does not include"], kind: "text", hint: "Mirpur" },
  ref: { label: "Referred by", group: "About the patient", ask: ["includes", "does not include"], kind: "text", hint: "Doctor or clinic" },
  chamber: { label: "Chamber", group: "About the patient", ask: ["is", "is not"], kind: "pick" },
  seen: { label: "Last visit", group: "Visits", ask: ["was in", "was not in"], kind: "time", time: "must" },
  missed: { label: "Missed appointment", group: "Visits", ask: ["yes", "no"], kind: "time", time: "any" },
  dues: { label: "Dental dues", group: "Visits", ask: ["owes", "does not owe"], kind: "amount" },
};
export const FIELD_KEYS = Object.keys(FIELDS) as FinderField[];

export const TIMES: Array<[days: number, label: string]> = [
  [7, "the last 7 days"],
  [30, "the last 30 days"],
  [90, "the last 3 months"],
  [180, "the last 6 months"],
  [365, "the last year"],
  [730, "the last 2 years"],
];

/** A rule as it starts. A last visit needs a time, so it has one from the start. */
export const newRule = (field: FinderField): FinderRule => (FIELDS[field].time === "must" ? { field, within: 180 } : { field });

/** Why a rule is not used yet; "" when it is ready. */
export function problem(r: FinderRule): string {
  const { kind, time } = FIELDS[r.field];
  if (r.min !== undefined && r.max !== undefined && r.min > r.max) return "The first number must be the smaller one";
  if (kind === "range" && r.min === undefined && r.max === undefined) return "Fill in a number";
  if ((kind === "text" || kind === "result") && !(r.text ?? "").split(/[,،]/).some((w) => /[^/()+,.;:\s[\]*-]/.test(w))) return "Fill in the words to look for";
  if (kind === "pick" && !r.text) return "Choose one";
  if (time === "must" && !r.within) return "Choose a time";
  return "";
}

/** The rules that are ready, as the server takes them; null when none is. */
export function toFilter(any: boolean, rules: FinderRule[]): Finder | null {
  const ready = rules.filter((r) => !problem(r)).map((r) => ({ ...r, ...(r.text !== undefined ? { text: r.text.trim() } : {}) }));
  return ready.length ? { ...(any ? { any: true as const } : {}), rules: ready } : null;
}

/** A filter from the address or a saved search; null when it is not one. */
export function readFilter(raw: string | Finder | null | undefined): Finder | null {
  if (!raw) return null;
  try {
    const f = (typeof raw === "string" ? JSON.parse(raw) : raw) as Finder;
    if (!Array.isArray(f.rules)) return null;
    return toFilter(f.any === true, f.rules.filter((r) => r && Object.hasOwn(FIELDS, r.field)).slice(0, MAX_RULES));
  } catch {
    return null;
  }
}

/** Splits "Napa, Ac" into what is finished and the word being typed, so a suggestion replaces only that word. */
export function typing(text: string): { before: string; word: string } {
  const at = Math.max(text.lastIndexOf(","), text.lastIndexOf("،")) + 1;
  return { before: at ? `${text.slice(0, at)} ` : "", word: text.slice(at).trim() };
}
