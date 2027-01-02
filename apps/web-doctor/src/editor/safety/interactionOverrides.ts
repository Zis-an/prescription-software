/**
 * Reasons a doctor gave to prescribe two interacting medicines together.
 *
 * Each reason belongs to one pair of drugs. They are kept in a sheet of their
 * own under `content.specialty`, because the server keeps such sheets and drops
 * fields it does not know. No form has this id, so it is never printed.
 */

import type { RxContentV2, SpecialtySheet } from "../content";

export const INTERACTION_SHEET = "rx-interaction-overrides";
/** The server keeps 500 letters of a field; the rest holds the drug names. */
export const MAX_INTERACTION_REASON = 300;
const MAX_NAME = 80;

export type DrugPair = { key: string; drugs: [string, string] };

type Stored = { drugs: [string, string]; reason: string };

/** A drug as pairs know it: its generic, else the name typed. */
export const drugName = (m: { brand: string; generic?: string }) =>
  (m.generic?.trim() || m.brand).trim().toLowerCase().replace(/\s+/g, " ").slice(0, MAX_NAME);

function hash(s: string, seed: number) {
  let h = seed;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}

/** One pair under one interaction rule, whichever drug comes first. */
export function drugPair(rule: string, a: string, b: string): DrugPair {
  const drugs = [a, b].sort() as [string, string];
  const id = JSON.stringify(drugs);
  // The server keeps 60 letters of a key.
  return { key: `${rule.slice(0, 40)}:${hash(id, 2166136261)}${hash(id, 5381)}`, drugs };
}

export function encodeOverride(pair: DrugPair, reason: string): string {
  let text = reason.trim().slice(0, MAX_INTERACTION_REASON);
  const out = () => JSON.stringify({ drugs: pair.drugs, reason: text } satisfies Stored);
  while (out().length > 500 && text) text = text.slice(0, -1);
  return text ? out() : "";
}

export const interactionOverrides = (c: Pick<RxContentV2, "specialty">): SpecialtySheet => c.specialty?.[INTERACTION_SHEET] ?? {};

export function overrideReason(c: Pick<RxContentV2, "specialty">, pair: DrugPair): string {
  const raw = interactionOverrides(c)[pair.key];
  if (!raw) return "";
  try {
    const v = JSON.parse(raw) as Partial<Stored>;
    return v.drugs?.[0] === pair.drugs[0] && v.drugs?.[1] === pair.drugs[1] && typeof v.reason === "string" ? v.reason.trim() : "";
  } catch {
    return "";
  }
}

/** Takes every interaction reason out. Changes `c`. */
export function dropInteractionOverrides(c: Pick<RxContentV2, "specialty">): void {
  if (!c.specialty?.[INTERACTION_SHEET]) return;
  delete c.specialty[INTERACTION_SHEET];
  if (!Object.keys(c.specialty).length) delete c.specialty;
}

/** A reason was given for one patient: a copy for anyone else starts without. Changes and returns `c`. */
export function overridesFor(c: RxContentV2, fromPatientId: string | undefined, toPatientId: string | undefined): RxContentV2 {
  if (!fromPatientId || !toPatientId || fromPatientId === toPatientId) return c;
  dropInteractionOverrides(c);
  for (const l of c.rx) delete l.allergyOverride;
  return c;
}
