/** Calendar days as "YYYY-MM-DD" in clinic (Bangladesh) time. Pure, see days.test.ts. */

export const clinicToday = (now = Date.now()) => new Date(now + 6 * 3_600_000).toISOString().slice(0, 10);

/** The clinic day of a timestamp with a zone; anything else is returned as it is. */
export function clinicDayOfStamp(at: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i.test(at)) return at;
  const t = Date.parse(at);
  return Number.isNaN(t) ? at : clinicToday(t);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const dayText = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });

/** "17:30" as "5:30 pm". */
export function clock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (d: string | null | undefined): d is string => !!d && DAY.test(d) && !Number.isNaN(Date.parse(d));

/** Most days from the first of a range to its last. */
export const MAX_SPAN = 91;

/** The days the list shows: today when nothing (or nonsense) is asked, `to` never before `from`, at most 92 days. */
export function rangeOf(from: string | null | undefined, to: string | null | undefined, today: string): { from: string; to: string } {
  const f = isDay(from) ? from : isDay(to) ? to : today;
  let t = isDay(to) && to >= f ? to : f;
  if (t > addDays(f, MAX_SPAN)) t = addDays(f, MAX_SPAN);
  return { from: f, to: t };
}

/** First and last day of the month holding `day`. */
export function monthOf(day: string): [string, string] {
  const first = `${day.slice(0, 7)}-01`;
  return [first, addDays(addDays(first, 32).slice(0, 7) + "-01", -1)];
}

/** The weeks (Sunday first) that hold a month, as whole weeks. */
export function monthGrid(day: string): string[] {
  const [first, last] = monthOf(day);
  const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
  const from = addDays(first, -weekday(first));
  const to = addDays(last, 6 - weekday(last));
  const days = [from];
  while (days[days.length - 1] < to) days.push(addDays(days[days.length - 1], 1));
  return days;
}

/**
 * A click on a day in the calendar. `start` is the day clicked before, if a
 * range can still be made with it. The same day again keeps the single day; a
 * day more than `maxSpan` off starts over.
 */
export function pickDay(start: string | null, day: string, maxSpan = Infinity): { from: string; to: string; start: string | null } {
  if (!start) return { from: day, to: day, start: day };
  const [from, to] = start < day ? [start, day] : [day, start];
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 > maxSpan ? { from: day, to: day, start: day } : { from, to, start: null };
}
