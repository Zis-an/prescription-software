/** The Summary tab: what was found on each visit date, and test results side by side. Pure. */

import type { LabRow } from "./timeline";

export type SummaryDay = { day: string; complaints: string[]; diagnoses: string[]; investigations: string[] };

/** One row per date, newest first. Two prescriptions of one day share a row, without repeats. */
export function summaryDays(visits: SummaryDay[]): SummaryDay[] {
  const days = new Map<string, SummaryDay>();
  const add = (to: string[], from: string[]) => {
    for (const x of from.map((s) => s.trim())) if (x && !to.some((o) => o.toLowerCase() === x.toLowerCase())) to.push(x);
  };
  for (const v of visits) {
    const row = days.get(v.day) ?? { day: v.day, complaints: [], diagnoses: [], investigations: [] };
    add(row.complaints, v.complaints);
    add(row.diagnoses, v.diagnoses);
    add(row.investigations, v.investigations);
    days.set(v.day, row);
  }
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
}

/** "1,200" → 1200, "< 0.5" → 0.5; "120/80" or "Positive" → null. */
export function numberIn(value: string): number | null {
  const m = /^[<>≤≥]?\s*(-?\d+(?:\.\d+)?)$/.exec(value.trim().replace(/(\d),(?=\d{2,3}(\D|$))/g, "$1"));
  return m ? Number(m[1]) : null;
}

export type TestCell = Pick<LabRow, "value" | "flag" | "unit">;
export type TestRow = {
  name: string;
  unit: string;
  cells: Record<string, TestCell>;
  /** Numeric results in the test's latest unit, oldest first: the trend line. */
  points: { day: string; value: number }[];
};

const sameUnit = (a: string, b: string) => a.replace(/\s/g, "").toLowerCase() === b.replace(/\s/g, "").toLowerCase();

/** Tests by date. `rows` come newest first (timeline.ts labRows); of one day the first result is kept. */
export function testGrid(rows: LabRow[], dayOf: (at: string) => string): { days: string[]; tests: TestRow[] } {
  const tests = new Map<string, TestRow>();
  const days = new Set<string>();
  for (const r of rows) {
    const day = dayOf(r.at);
    const key = r.name.trim().toLowerCase();
    if (!day || !key || !r.value.trim()) continue;
    days.add(day);
    const t = tests.get(key) ?? { name: r.name.trim(), unit: r.unit, cells: {}, points: [] };
    tests.set(key, t);
    if (t.cells[day]) continue;
    t.cells[day] = { value: r.value, flag: r.flag, unit: r.unit };
    const value = numberIn(r.value);
    if (value !== null && sameUnit(r.unit, t.unit)) t.points.unshift({ day, value });
  }
  return { days: [...days].sort((a, b) => b.localeCompare(a)), tests: [...tests.values()] };
}

/** Test name in lower case → the day whose result the doctor compares with (api/src/baselines). */
export type Baselines = Record<string, string>;
export type Change = { text: string; dir: "up" | "down" | "same" | "" };

/** The day of a test's baseline, when that result is still there. */
export function baselineDay(t: TestRow, marks: Baselines): string | null {
  const day = marks[t.name.toLowerCase()];
  return day && t.cells[day] ? day : null;
}

/** How a result moved from the baseline. Words, "< 0.5" and results in another unit are shown side by side, not subtracted. */
export function changeFrom(base: TestCell, now: TestCell): Change {
  const plain = (v: string) => (/^[<>≤≥]/.test(v.trim()) ? null : numberIn(v));
  const a = plain(base.value);
  const b = plain(now.value);
  const alike = sameUnit(base.unit, now.unit);
  if (a !== null && b !== null && alike) {
    const diff = Number((b - a).toFixed(2));
    if (!diff) return { text: "same", dir: "same" };
    const percent = a > 0 ? Math.round((Math.abs(b - a) / a) * 100) : 0;
    return { text: `${diff > 0 ? "↑" : "↓"} ${Math.abs(diff)}${percent ? ` (${percent}%)` : ""}`, dir: diff > 0 ? "up" : "down" };
  }
  if (alike && base.value.trim().toLowerCase() === now.value.trim().toLowerCase()) return { text: "same", dir: "same" };
  const show = (c: TestCell) => (alike || !c.unit ? c.value : `${c.value} ${c.unit}`);
  return { text: `${show(base)} → ${show(now)}`, dir: "" };
}

/** The newest result after the baseline against it; null when there is none yet. */
export function sinceBaseline(t: TestRow, day: string): (Change & { day: string }) | null {
  const last = Object.keys(t.cells).sort().pop();
  return last && last > day ? { ...changeFrom(t.cells[day], t.cells[last]), day: last } : null;
}
