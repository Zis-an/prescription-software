/**
 * Follow-up dates from a prescription (A-01): pure rules, so they are tested
 * without a database.
 */

/** Bangladesh time: the clinic day a prescription is written on. */
const CLINIC_OFFSET_MS = 6 * 60 * 60 * 1000;

/** The clinic's calendar day (YYYY-MM-DD) at `at`. */
export function clinicDay(at: Date): string {
  return new Date(at.getTime() + CLINIC_OFFSET_MS).toISOString().slice(0, 10);
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day as YYYY-MM-DD, else null ("2026-02-30", "next week"). */
export function isoDay(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = ISO_DAY.exec(raw.trim());
  if (!m) return null;
  const d = new Date(`${m[0]}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === m[0] ? m[0] : null;
}

/** At most this far ahead: a later date is a typing mistake, not a booking. */
const MAX_AHEAD_DAYS = 2 * 365;

/**
 * The follow-up day to book, or null for none: a real date on or after the visit
 * day (the date picker allows today) and not years away. The content's date
 * (`legacy`) wins over the sent one.
 */
export function followUpDay(visitDay: string, ...candidates: unknown[]): string | null {
  for (const c of candidates) {
    const day = isoDay(c);
    if (!day) continue;
    const ahead = (Date.parse(day) - Date.parse(visitDay)) / 86_400_000;
    return ahead >= 0 && ahead <= MAX_AHEAD_DAYS ? day : null;
  }
  return null;
}

export const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** The follow-up as written on a prescription. `days` only when no date was given. */
export type WrittenFollowUp = { day: string | null; days?: number };

/** Reads the follow-up of a stored prescription, counted from the day it was signed. */
export function writtenFollowUp(rx: { followUpDate?: string | null; content?: unknown }, signedDay: string): WrittenFollowUp {
  const fu = (rx.content as { fu?: { date?: unknown; days?: unknown } | null } | null | undefined)?.fu;
  const date = isoDay(fu?.date);
  if (date) return { day: date };
  if (typeof fu?.days === "number" && fu.days > 0) return { day: dayOf(new Date(asDate(signedDay).getTime() + fu.days * 86_400_000)), days: fu.days };
  return { day: isoDay(rx.followUpDate) };
}

/** "After 7 days" stays the same follow-up when the prescription is saved again on another day. */
export function sameFollowUp(a: WrittenFollowUp, b: WrittenFollowUp): boolean {
  if (a.days && b.days) return a.days === b.days;
  return a.day === b.day;
}

/** Still expected: confirmed, and its day has not passed. Every other status is settled. */
export const isPending = (a: { status: string; date: string }, today: string) => (a.status === "confirmed" || a.status === "booked") && a.date >= today;

/** The patient is here: the follow-up is neither moved nor cancelled from a prescription. */
export const isHere = (status: string) => status === "room_in" || status === "arrived";

export type FollowUpStep = "keep" | "cancel" | "book";

/**
 * What saving a prescription again does to the follow-up it already has.
 * `before` is what the earlier version asked for; without it the booked day counts.
 */
export function followUpStep(
  was: { status: string; date: string },
  now: WrittenFollowUp,
  before: WrittenFollowUp | null,
  today: string,
): FollowUpStep {
  const pending = isPending(was, today);
  if (!now.day) return pending ? "cancel" : "keep";
  if (isHere(was.status)) return "keep";
  if (sameFollowUp(before ?? { day: was.date }, now)) return "keep";
  if (pending) return now.day >= today && now.day !== was.date ? "book" : "keep";
  // Settled: only a deliberate new day brings it back. Putting back a follow-up
  // the doctor took off the prescription may be for today too.
  if (was.status === "cancelled" && before && !before.day) return now.day >= today ? "book" : "keep";
  return now.day > today && now.day !== was.date ? "book" : "keep";
}
