import { BadRequestException } from "@nestjs/common";
import { clinicDay, isoDay } from "../appointments/follow-up";

/**
 * A patient's age (apps/shared/age.mjs is the same for the web apps). A typed
 * age is stored as an estimated birth date, so it grows by itself;
 * `ageYears` is kept in step for readers that only know years.
 */
export const BIRTH_PRECISIONS = ["exact", "day", "month", "year"] as const;

const DAY = 86_400_000;
const MAX_YEARS = 130;
const utc = (day: string) => new Date(`${day}T00:00:00Z`);

/** `day` moved by whole months; 31 January and a month is 28 or 29 February. */
function addMonths(day: string, n: number): string {
  const t = utc(day);
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + n + 1, 0));
  return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(t.getUTCDate(), last.getUTCDate()))).toISOString().slice(0, 10);
}

/** Whole years, months and days from birth to `on` (both YYYY-MM-DD). */
export function ageParts(birth: string, on: string) {
  if (on <= birth) return { y: 0, m: 0, d: 0 };
  const a = utc(birth);
  const b = utc(on);
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  while (months > 0 && addMonths(birth, months) > on) months -= 1;
  return { y: Math.floor(months / 12), m: months % 12, d: Math.round((utc(on).getTime() - utc(addMonths(birth, months)).getTime()) / DAY) };
}

type Stored = { ageYears?: number | null; birthDate?: Date | null; birthPrecision?: string | null };

/**
 * The age columns to write for what a client sent, {} to leave them alone.
 * An older client sends only `ageYears`: it becomes an estimated birth date,
 * unless it is the age the patient already has (a form sent back unchanged).
 */
export function birthFields(sent: { ageYears?: unknown; birthDate?: unknown; birthPrecision?: unknown }, stored?: Stored | null, today = clinicDay(new Date())): Stored {
  if (sent.birthDate !== undefined && sent.birthDate !== null) {
    const day = isoDay(typeof sent.birthDate === "string" ? sent.birthDate.slice(0, 10) : sent.birthDate);
    if (!day || day > today || ageParts(day, today).y > MAX_YEARS) throw new BadRequestException("The date of birth is not a possible date");
    const precision = (BIRTH_PRECISIONS as readonly unknown[]).includes(sent.birthPrecision) ? (sent.birthPrecision as string) : "exact";
    return { birthDate: utc(day), birthPrecision: precision, ageYears: ageParts(day, today).y };
  }
  const n = sent.ageYears;
  if (typeof n === "number" && Number.isInteger(n)) {
    if (stored?.birthDate && ageParts(stored.birthDate.toISOString().slice(0, 10), today).y === n) return {};
    // Out of range: kept as it was sent, as before, but no birth date can come from it.
    if (n < 0 || n > MAX_YEARS) return { ageYears: n, birthDate: null, birthPrecision: null };
    return { ageYears: n, birthDate: utc(addMonths(today, -12 * n)), birthPrecision: "year" };
  }
  return sent.birthDate === null || n === null ? { ageYears: null, birthDate: null, birthPrecision: null } : {};
}

/** "35 yrs", "2 yrs 3 months", "5 months", "12 days": no more exact than it was given. */
export function ageText(p: Stored, on: string): string {
  const part = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const years = (n: number) => part(n, "yr", "yrs");
  if (!p.birthDate) return p.ageYears == null ? "" : years(p.ageYears);
  const { y, m, d } = ageParts(p.birthDate.toISOString().slice(0, 10), on);
  if (y >= 5 || (p.birthPrecision === "year" && y)) return years(y);
  if (p.birthPrecision === "year") return "under 1 yr";
  if (y) return [years(y), m && part(m, "month", "months")].filter(Boolean).join(" ");
  if (m) return [part(m, "month", "months"), m < 3 && d && p.birthPrecision !== "month" && part(d, "day", "days")].filter(Boolean).join(" ");
  return p.birthPrecision === "month" ? "under 1 month" : part(d, "day", "days");
}

/** For pages anyone with a link or code can open: the age on the day of the prescription, never the birth date. */
export function publicAge<T extends Stored>(patient: T, signedAt: Date | null): Omit<T, "birthDate" | "birthPrecision"> & { ageText: string } {
  const { birthDate: _date, birthPrecision: _precision, ...rest } = patient;
  return { ...rest, ageText: ageText(patient, clinicDay(signedAt ?? new Date())) };
}
