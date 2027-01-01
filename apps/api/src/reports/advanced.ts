/** The Advanced report's dates and sums. Pure; days are clinic days (yyyy-mm-dd). */

import { isoDay } from "../appointments/follow-up";
import { shownStatus } from "../appointments/status";
import { addDays, startOf, type Period, type Unit } from "./periods";

/** A year and a day: 1 January to 1 January. */
export const MAX_DAYS = 367;
export const daysIn = (p: Period) => Math.round((Date.parse(p.to) - Date.parse(p.from)) / 86_400_000) + 1;

/** The asked dates, or a message saying what is wrong with them. */
export function rangeOf(from: unknown, to: unknown, today: string): Period | string {
  const p = { from: isoDay(from), to: isoDay(to) };
  if (!p.from || !p.to) return "Choose the first and the last day";
  if (p.from > p.to) return "The first day is after the last day";
  if (p.to > today) return "The last day is in the future";
  return daysIn(p as Period) > MAX_DAYS ? "Choose one year or less" : (p as Period);
}

/** As many days just before. */
export const beforeOf = (p: Period): Period => ({ from: addDays(p.from, -daysIn(p)), to: addDays(p.from, -1) });

/** The range in days, weeks or months, by its length. The first and last may be cut short by it. */
export function steps(p: Period): { unit: Unit; list: Period[] } {
  const days = daysIn(p);
  const unit: Unit = days <= 31 ? "day" : days <= 92 ? "week" : "month";
  const list: Period[] = [];
  for (let from = p.from; from <= p.to; ) {
    // 31 days on is always in the next month, 7 in the next week.
    const next = startOf(unit, addDays(startOf(unit, from), unit === "month" ? 31 : unit === "week" ? 7 : 1));
    const end = addDays(next, -1);
    list.push({ from, to: end < p.to ? end : p.to });
    from = next;
  }
  return { unit, list };
}

/** Sums of days, for each step. */
export function sumBy(list: readonly Period[], rows: readonly { day: string; n: number }[]): number[] {
  return list.map((p) => rows.reduce((sum, r) => (r.day >= p.from && r.day <= p.to ? sum + r.n : sum), 0));
}

export type Booked = { seen: number; missed: number; cancelled: number; open: number };

/** What became of appointments. One left open on a past day was missed, as on the Appointments page. */
export function outcomes(rows: readonly { status: string; day: string; n: number }[], today: string): Booked {
  const out: Booked = { seen: 0, missed: 0, cancelled: 0, open: 0 };
  for (const r of rows) {
    const s = shownStatus(r.status, r.day, today);
    out[s === "completed" || s === "followup" ? "seen" : s === "no_show" ? "missed" : s === "cancelled" ? "cancelled" : "open"] += r.n;
  }
  return out;
}
