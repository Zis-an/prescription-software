/** The first-login setup, as data (pure: no React). */

import type { GroupContent, GroupSection } from "../groups/apply";

export const ONBOARDING_PATH = "/welcome";
export const STEPS = ["You and your chamber", "Print profile", "Sections and templates"] as const;

/** The name the server gives a clinic's first chamber (DEFAULT_CHAMBER_NAME in the API). */
const UNNAMED_CHAMBER = "Default chamber";

/** Offered by name. Each has its own templates (apps/api/prisma/presets/top); any other can be typed. */
export const SPECIALTIES = [
  "General medicine",
  "Cardiology",
  "Dentistry",
  "Dermatology",
  "Diabetology",
  "Endocrinology",
  "ENT",
  "Gastroenterology",
  "General surgery",
  "Gynecology and obstetrics",
  "Hematology",
  "Hepatology",
  "Nephrology",
  "Neurology",
  "Neurosurgery",
  "Nutrition",
  "Oncology",
  "Ophthalmology",
  "Orthopedics",
  "Pediatrics",
  "Pediatric surgery",
  "Physical medicine",
  "Plastic surgery",
  "Psychiatry",
  "Pulmonology",
  "Rheumatology",
  "Ultrasonology",
  "Urology",
  "Vascular surgery",
] as const;

/** True only when the server says so: an older API does not send the field. */
export const needsOnboarding = (user: Record<string, unknown> | undefined): boolean => !!user && user.onboardedAt === null;

/** What sign-up stores when nobody chose a specialty. */
export const chosenSpecialty = (specialty: string | undefined): string => (/^general$/i.test(specialty?.trim() ?? "") ? "" : specialty?.trim() ?? "");

/** The chamber's own name, or the clinic's while the chamber still has none. */
export const chamberName = (name: string, clinic: string): string => (name.trim() && name.trim() !== UNNAMED_CHAMBER ? name : clinic);

/** Whole taka; null when the box is empty or not a number. */
export const taka = (raw: string): number | null => (/^\d{1,7}$/.test(raw.trim()) ? Number(raw.trim()) : null);

const DEGREES = /<p([^>]*)>\s*\{\{\s*doctor\.qualification\s*\}\}\s*<\/p>/;
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The header still prints the standard degrees line, so the doctor's own can take its place. */
export const hasDegreesLine = (cells: readonly string[]): boolean => cells.some((c) => DEGREES.test(c));

/** The header with the doctor's degrees as typed, a paragraph for each line. Nothing typed changes nothing. */
export function withDegrees(cells: readonly string[], typed: string): string[] {
  const lines = typed.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.length ? cells.map((c) => c.replace(DEGREES, (_, attrs: string) => lines.map((l) => `<p${attrs}>${escape(l)}</p>`).join(""))) : [...cells];
}

type Template = { id: string; section: GroupSection; name: string; content: GroupContent; general?: boolean };

export const sameTemplate = (a: { section: string; name: string }, b: { section: string; name: string }): boolean =>
  a.section === b.section && a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

/** The ready-made templates to offer, by section: the doctor's own field first, then the general ones. */
export function templatesToOffer<T extends Template>(list: readonly T[]): Map<GroupSection, T[]> {
  const out = new Map<GroupSection, T[]>();
  for (const t of [...list.filter((x) => !x.general), ...list.filter((x) => x.general)]) out.set(t.section, [...(out.get(t.section) ?? []), t]);
  return out;
}
