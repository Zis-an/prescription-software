/** The Advanced report: its dates, and the same figures as tables for print and Excel. Pure. */

import { addDays } from "../appointments/days.ts";
import { periodLabel, type Unit } from "./labels.ts";

export type Named = { name: string; count: number };
export type Sex = "female" | "male" | "other";
export type People = { first: number; returning: number; ages: ({ label: string } & Record<Sex, number>)[] };
export type Booked = { seen: number; missed: number; cancelled: number; open: number };
export type Step = { from: string; to: string; prescriptions: number; income: number | null };
/** Money is null when the clinic's plan has no visit fees. */
export type Advanced = {
  from: string;
  to: string;
  before: { from: string; to: string };
  unit: Unit;
  now: { prescriptions: number; patients: number; medicines: number; income: number | null };
  earlier: { prescriptions: number; patients: number; income: number | null };
  steps: Step[];
  people: People;
  topComplaints: Named[];
  topDiagnoses: Named[];
  topTests: Named[];
  topMedicines: Named[];
  /** `day` 0 is Sunday; clinic time. */
  hours: { day: number; hour: number; n: number }[];
  followUps: Booked;
  appointments: Booked;
  chambers: { name: string; prescriptions: number; patients: number; income: number | null }[];
};

export const RANGES = [
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["3m", "3 months"],
  ["12m", "12 months"],
] as const;
export type RangeKey = (typeof RANGES)[number][0];

/** The days up to today. Months go back to the day after the same date: 2 Jan to 1 Jan is 12 months. */
export function rangeDays(key: RangeKey, today: string): { from: string; to: string } {
  if (key === "7d" || key === "30d") return { from: addDays(today, key === "7d" ? -6 : -29), to: today };
  const d = new Date(`${today}T00:00:00Z`);
  const date = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - (key === "3m" ? 3 : 12));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(date, last));
  return { from: addDays(d.toISOString().slice(0, 10), 1), to: today };
}

export const taka = (n: number) => `${n.toLocaleString("en-IN")} Tk`;
/** Weeks start on Saturday here. */
export const WEEK = [6, 0, 1, 2, 3, 4, 5];
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** 0 → "12 am", 18 → "6 pm". */
export const hourText = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
export const perRx = (a: Advanced) => (a.now.prescriptions ? (a.now.medicines / a.now.prescriptions).toFixed(1) : "0");
/** Of the appointments whose day has come: those seen. Null when there are none. */
export const kept = (b: Booked): number | null => (b.seen + b.missed ? Math.round((b.seen / (b.seen + b.missed)) * 100) : null);

export type Table = { title: string; head: string[]; rows: (string | number)[][] };

/** Every figure of the page, in its order. Lists without anything are left out. */
export function tables(a: Advanced): Table[] {
  const money = a.now.income !== null;
  const names = (title: string, rows: Named[]): Table => ({ title, head: ["Name", "Prescriptions"], rows: rows.map((r) => [r.name, r.count]) });
  const booked = (name: string, b: Booked) => [name, b.seen, b.missed, b.cancelled, b.open];
  const byDay = WEEK.map((day) => [DAYS[day], a.hours.filter((h) => h.day === day).reduce((n, h) => n + h.n, 0)]);
  const byHour = [...new Set(a.hours.map((h) => h.hour))].sort((x, y) => x - y).map((hour) => [hourText(hour), a.hours.filter((h) => h.hour === hour).reduce((n, h) => n + h.n, 0)]);
  const list: Table[] = [
    {
      title: "Summary",
      head: ["", "These days", "As many days before"],
      rows: [
        ["Patients prescribed for", a.now.patients, a.earlier.patients],
        ["Prescriptions", a.now.prescriptions, a.earlier.prescriptions],
        ...(money ? [["Income (Tk)", a.now.income!, a.earlier.income ?? 0]] : []),
        ["Medicines per prescription", perRx(a), ""],
      ],
    },
    { title: "New and returning patients", head: ["", "Patients"], rows: [["First visit", a.people.first], ["Came back", a.people.returning]] },
    { title: "Age and sex", head: ["Age", "Female", "Male", "Other or not recorded"], rows: a.people.ages.map((g) => [g.label, g.female, g.male, g.other]) },
    names("Most common complaints", a.topComplaints),
    names("Most common diagnoses", a.topDiagnoses),
    names("Most prescribed medicines", a.topMedicines),
    names("Tests advised most", a.topTests),
    { title: "Busiest days", head: ["Day", "Prescriptions"], rows: a.hours.length ? byDay : [] },
    { title: "Busiest hours", head: ["From", "Prescriptions"], rows: byHour },
    { title: "Appointments", head: ["", "Came", "Missed", "Cancelled", "Still to come"], rows: [booked("Follow-ups", a.followUps), booked("Other appointments", a.appointments)] },
    { title: "Over time", head: ["Days", "Prescriptions", ...(money ? ["Income (Tk)"] : [])], rows: a.steps.map((s) => [stepLabel(a.unit, s), s.prescriptions, ...(money ? [s.income ?? 0] : [])]) },
    { title: "Chambers", head: ["Chamber", "Prescriptions", "Patients", ...(money ? ["Income (Tk)"] : [])], rows: a.chambers.map((c) => [c.name, c.prescriptions, c.patients, ...(money ? [c.income ?? 0] : [])]) },
  ];
  return list.filter((t) => t.rows.length);
}

/** A month or week cut short by the range is named by its days. */
export function stepLabel(unit: Unit, s: { from: string; to: string }): string {
  if (unit === "month" && (!s.from.endsWith("-01") || !addDays(s.to, 1).endsWith("-01"))) return s.from === s.to ? periodLabel("day", s.from, s.to) : periodLabel("week", s.from, s.to);
  return s.from === s.to && unit === "week" ? periodLabel("day", s.from, s.to) : periodLabel(unit, s.from, s.to);
}

/** A file Excel opens with Bangla intact. Typed text that starts like a formula must not run. */
export function toCsv(title: string, list: Table[]): string {
  const cell = (v: string | number) => {
    if (typeof v === "number") return String(v);
    const safe = /^\s*[=+\-@]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [[title], ...list.flatMap((t) => [[], [t.title], t.head, ...t.rows])];
  return `\uFEFF${lines.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The tables for the doctor's letterhead. */
export function toHtml(intro: string, list: Table[]): string {
  const cell = (v: string | number, i: number, tag = "td") => `<${tag} style="border:1px solid #999;padding:2px 6px;text-align:${i ? "right" : "left"}">${esc(v)}</${tag}>`;
  return [
    `<p>${esc(intro)}</p>`,
    ...list.map(
      (t) =>
        `<p style="break-after:avoid"><strong>${esc(t.title)}</strong></p><table style="width:100%;border-collapse:collapse"><thead><tr>${t.head.map((h, i) => cell(h, i, "th")).join("")}</tr></thead><tbody>${t.rows
          .map((r) => `<tr style="break-inside:avoid">${r.map((v, i) => cell(v, i)).join("")}</tr>`)
          .join("")}</tbody></table>`,
    ),
  ].join("");
}
