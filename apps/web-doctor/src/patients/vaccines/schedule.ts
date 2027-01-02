/**
 * Vaccine schedule and due dates. Pure, see schedule.test.ts.
 *
 * TO BE CHECKED BY A DOCTOR before release (docs/VACCINE_REVIEW.md, with links),
 * and again when the EPI card changes. Compared with these in January 2027:
 * - child doses: EPI presentation of October 2019 (ages, 4 weeks between doses, 8
 *   between fIPV doses); MR at 9 and 15 months again in UNICEF Bangladesh, 2026
 * - typhoid (TCV): EPI directive, from 1 August 2026: one dose at 15 months, with
 *   MR 2 (The Daily Star, Dhaka Tribune). Plans from before it said 9 months.
 * - MR before 9 months: outbreak doses of 2026, in addition to the routine two
 * - tetanus for women: same EPI presentation (4 weeks, 6 months, 1 year, 1 year)
 * - HPV: Gavi: girls of class five or aged 10; one dose: PATH, and WHO allows it
 * - youngest ages, late starts, hepatitis B: WHO summary table 3, December 2026
 */

export type Every = { days?: number; months?: number };
export type ScheduledDose = {
  code: string;
  name: string;
  dose: number;
  /** Heading it is listed under. */
  visit: string;
  /** Due at this age… */
  age?: Every;
  /** …and never sooner than this after the dose before it. */
  after?: Every;
  /** Given at a younger age than this, it may not protect. */
  min?: Every;
};

const WEEKS4: Every = { days: 28 };
const PENTA = "Pentavalent (DPT, Hep B, Hib)";

export const CHILD: ScheduledDose[] = [
  { code: "bcg", name: "BCG", dose: 1, visit: "At birth", age: { days: 0 } },
  { code: "penta", name: PENTA, dose: 1, visit: "6 weeks", age: { days: 42 }, min: { days: 42 } },
  { code: "opv", name: "Oral polio (OPV)", dose: 1, visit: "6 weeks", age: { days: 42 }, min: { days: 42 } },
  { code: "pcv", name: "Pneumococcal (PCV)", dose: 1, visit: "6 weeks", age: { days: 42 }, min: { days: 42 } },
  { code: "fipv", name: "Injectable polio (fIPV)", dose: 1, visit: "6 weeks", age: { days: 42 }, min: { days: 42 } },
  { code: "penta", name: PENTA, dose: 2, visit: "10 weeks", age: { days: 70 }, after: WEEKS4 },
  { code: "opv", name: "Oral polio (OPV)", dose: 2, visit: "10 weeks", age: { days: 70 }, after: WEEKS4 },
  { code: "pcv", name: "Pneumococcal (PCV)", dose: 2, visit: "10 weeks", age: { days: 70 }, after: WEEKS4 },
  { code: "penta", name: PENTA, dose: 3, visit: "14 weeks", age: { days: 98 }, after: WEEKS4 },
  { code: "opv", name: "Oral polio (OPV)", dose: 3, visit: "14 weeks", age: { days: 98 }, after: WEEKS4 },
  { code: "pcv", name: "Pneumococcal (PCV)", dose: 3, visit: "14 weeks", age: { days: 98 }, after: WEEKS4 },
  { code: "fipv", name: "Injectable polio (fIPV)", dose: 2, visit: "14 weeks", age: { days: 98 }, after: { days: 56 } },
  { code: "mr", name: "Measles-rubella (MR)", dose: 1, visit: "9 months", age: { months: 9 }, min: { months: 9 } },
  { code: "mr", name: "Measles-rubella (MR)", dose: 2, visit: "15 months", age: { months: 15 }, after: WEEKS4 },
  { code: "tcv", name: "Typhoid conjugate (TCV)", dose: 1, visit: "15 months", age: { months: 15 }, min: { months: 6 } },
];
export const HPV: ScheduledDose[] = [{ code: "hpv", name: "HPV", dose: 1, visit: "10 years, girls", age: { months: 120 }, min: { months: 108 } }];
export const TETANUS: ScheduledDose[] = [
  { code: "td", name: "Tetanus (TT / Td)", dose: 1, visit: "Women of 15 to 49 years" },
  { code: "td", name: "Tetanus (TT / Td)", dose: 2, visit: "Women of 15 to 49 years", after: { days: 28 } },
  { code: "td", name: "Tetanus (TT / Td)", dose: 3, visit: "Women of 15 to 49 years", after: { months: 6 } },
  { code: "td", name: "Tetanus (TT / Td)", dose: 4, visit: "Women of 15 to 49 years", after: { months: 12 } },
  { code: "td", name: "Tetanus (TT / Td)", dose: 5, visit: "Women of 15 to 49 years", after: { months: 12 } },
];
/** Offered by name. Shown as a course only once the first dose is recorded. */
export const HEPB: ScheduledDose[] = [
  { code: "hepb", name: "Hepatitis B", dose: 1, visit: "Hepatitis B" },
  { code: "hepb", name: "Hepatitis B", dose: 2, visit: "Hepatitis B", after: { months: 1 } },
  { code: "hepb", name: "Hepatitis B", dose: 3, visit: "Hepatitis B", after: { months: 5 } },
];
/** Vaccines without a course here: the doctor sets the next date. */
export const OTHERS = ["Influenza", "Chickenpox (varicella)", "Hepatitis A", "Rotavirus", "Rabies", "Cholera", "Meningococcal", "Pneumococcal (adult)", "Typhoid", "MMR", "COVID-19"];

export type Given = { id: string; code: string | null; name: string; dose: number | null; givenOn: string | null; nextOn: string | null; brand: string | null; batchNo: string | null; place: string | null; note: string | null; doctor: { id: string; fullName: string } };
export type State = "given" | "late" | "now" | "next" | "waits" | "open";
export type Row = ScheduledDose & { state: State; due?: string; given?: Given };
export type Person = { sex: string; ageYears?: number | null; birthDate?: string | null; birthPrecision?: string | null };

const DAY = 86_400_000;
export function add(day: string, by: Every): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (by.months) {
    const date = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + by.months);
    // 31 August and 6 months is the last day of February.
    d.setUTCDate(Math.min(date, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  return new Date(d.getTime() + (by.days ?? 0) * DAY).toISOString().slice(0, 10);
}

/** Days past the due day before a dose is called late. */
const GRACE = 28;

/** A birth date good enough to work out due dates: not one made from "2 years". */
export const knownBirth = (p: Person) => (p.birthDate && p.birthPrecision !== "year" ? p.birthDate : null);
/** Then due dates are only near: the age was given in months. */
export const nearBirth = (p: Person) => !!p.birthDate && p.birthPrecision === "month";

/** MR given in an outbreak before 9 months: an extra dose, the two routine ones are still due. */
export const MR_EARLY = { code: "mr0", name: "Measles-rubella (MR), early dose" };
/** Younger than `min` on that day. With an age in months, only when it is sure. */
function tooYoung(p: Person, min: Every, on: string | null): boolean {
  const born = knownBirth(p);
  return !!born && !!on && on < add(add(born, min), { days: nearBirth(p) ? -31 : 0 });
}
export const isEarlyMr = (p: Person, d: { code?: string | null; dose?: number | null }, on: string | null) => d.code === "mr" && d.dose === 1 && tooYoung(p, { months: 9 }, on);

/** The courses that concern this patient: by age and sex, or because a dose was recorded. */
export function coursesFor(p: Person, given: readonly Given[]): ScheduledDose[] {
  const age = p.ageYears ?? null;
  const woman = /^f/i.test(p.sex);
  const has = (list: ScheduledDose[]) => list.some((d) => given.some((g) => g.code === d.code));
  return [
    ...((age != null && age < 5) || has(CHILD) ? CHILD : []),
    ...((woman && age != null && age >= 9 && age < 15) || has(HPV) ? HPV : []),
    ...((woman && age != null && age >= 15 && age < 50) || has(TETANUS) ? TETANUS : []),
    ...(has(HEPB) ? HEPB : []),
  ];
}

/** Each dose of the courses: given, or when it is due. */
export function schedule(p: Person, given: readonly Given[], today: string): Row[] {
  const born = knownBirth(p);
  const find = (code: string, dose: number) => given.find((g) => g.code === code && g.dose === dose);
  // When each dose not given yet is expected, so the next one of its course comes after it.
  const expected = new Map<string, string>();
  return coursesFor(p, given).map((d): Row => {
    const g = find(d.code, d.dose);
    if (g) return { ...d, state: "given", given: g };
    const before = d.dose > 1 ? find(d.code, d.dose - 1) : undefined;
    const byAge = d.age && born ? add(born, d.age) : undefined;
    // What the doctor set comes before the schedule.
    const last = before ? before.givenOn : expected.get(`${d.code}:${d.dose - 1}`);
    // An early MR dose does not count, but the first routine one keeps 4 weeks from it.
    const early = d.code === "mr" && d.dose === 1 ? given.filter((g) => g.code === MR_EARLY.code && g.givenOn).map((g) => g.givenOn!).sort().pop() : undefined;
    const byGap = last && d.after ? add(last, d.after) : early ? add(early, WEEKS4) : undefined;
    if (d.dose > 1 && !before && (!last || !byAge || byAge <= today)) return { ...d, state: "waits" };
    const due = before?.nextOn ?? [byAge, byGap].filter((x): x is string => !!x).sort().pop();
    if (!due) return { ...d, state: "open" };
    expected.set(`${d.code}:${d.dose}`, due > today ? due : today);
    return { ...d, due, state: due > today ? "next" : add(due, { days: GRACE }) < today ? "late" : "now" };
  });
}

/** What the doctor should look at: doses given too soon, and courses started late. No date is changed. */
export function cautions(p: Person, given: readonly Given[]): string[] {
  const born = knownBirth(p);
  const course = coursesFor(p, given);
  const notes: string[] = [];
  for (const d of course) {
    const g = given.find((x) => x.code === d.code && x.dose === d.dose);
    if (!g?.givenOn) continue;
    const name = doseName(d, course);
    if (isEarlyMr(p, g, g.givenOn)) notes.push(`${name} was given before 9 months, so it is an extra dose. Remove it and record it again: it is then kept as an early dose, and dose 1 stays due.`);
    else if (d.min && tooYoung(p, d.min, g.givenOn)) notes.push(`${name} was given younger than the lowest age, ${d.min.days ? `${d.min.days / 7} weeks` : d.min.months! < 24 ? `${d.min.months} months` : `${d.min.months! / 12} years`}. Check if it must be given again.`);
    const before = given.find((x) => x.code === d.code && x.dose === d.dose - 1)?.givenOn;
    // Hepatitis B: 5 months is the usual gap, not the shortest.
    if (before && d.after && d.code !== "hepb" && g.givenOn < add(before, d.after)) notes.push(`${name} was given sooner than ${gapText(d.after)} after dose ${d.dose - 1}. Check if it must be given again.`);
  }
  const first = (code: string) => given.find((g) => g.code === code && g.dose === 1)?.givenOn;
  const startedBy = (code: string, months: number) => !!born && !!first(code) && first(code)! >= add(born, { months });
  if (startedBy("penta", 12) && !given.some((g) => g.code === "penta" && g.dose === 3)) notes.push("Pentavalent was started after 12 months. WHO advises doses at 0, 1 and 6 months; the dates here use 4 weeks. Set the next date yourself.");
  if (startedBy("pcv", 12)) {
    const need = startedBy("pcv", 24) ? 1 : 2;
    if (!given.some((g) => g.code === "pcv" && g.dose === 3)) notes.push(`PCV was started after ${need === 1 ? "24" : "12"} months. WHO advises ${need === 1 ? "1 dose" : "2 doses"} in all, so later ones may not be needed.`);
  }
  return notes;
}
const gapText = (e: Every) => (e.days ? `${e.days / 7} weeks` : e.months === 12 ? "1 year" : `${e.months} months`);

/** Doses that are not part of a course above: typed by name, or extra ones. */
export const outside = (p: Person, given: readonly Given[]) => {
  const inCourse = new Set(coursesFor(p, given).map((d) => `${d.code}:${d.dose}`));
  return given.filter((g) => !inCourse.has(`${g.code}:${g.dose}`));
};

/** Next dates the doctor set for vaccines outside the courses, until a later dose is recorded. */
export function nextOutside(p: Person, given: readonly Given[], today: string): Array<{ given: Given; due: string; state: "late" | "now" | "next" }> {
  const same = (a: Given, b: Given) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
  // The last dose of a course has no row after it to carry a date the doctor set.
  const course = coursesFor(p, given);
  const has = (g: Given, dose: number) => course.some((d) => d.code === g.code && d.dose === dose);
  return given
    .filter((g) => !has(g, (g.dose ?? 0) + 1) || !has(g, g.dose ?? 0))
    .filter((g) => g.nextOn && !given.some((o) => o.id !== g.id && same(o, g) && (o.givenOn ?? "") > (g.givenOn ?? "")))
    .map((g) => ({ given: g, due: g.nextOn!, state: g.nextOn! > today ? "next" : add(g.nextOn!, { days: GRACE }) < today ? "late" : "now" }));
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** A date for the card, kept on one line. */
const dmy = (d?: string | null) => (d ? `<span style="white-space:nowrap">${d.split("-").reverse().join("/")}</span>` : "");
export const doseName = (d: { name: string; dose: number | null }, courses: readonly { name: string; dose: number }[]) =>
  d.dose && courses.filter((c) => c.name === d.name).length > 1 ? `${d.name} ${d.dose}` : d.name;

/** The card, printed on the doctor's letterhead. */
export function cardHtml(p: Person, who: Array<[string, string]>, given: readonly Given[], today: string): string {
  const rows = schedule(p, given, today);
  const cell = (t: string, tag = "td") => `<${tag} style="border:1px solid #999;padding:3px 6px;text-align:left">${t}</${tag}>`;
  const near = nearBirth(p) ? "about " : "";
  const line = (name: string, g: Given | undefined, due?: string) =>
    `<tr>${[esc(name), g ? dmy(g.givenOn) || "Given, date not known" : "", esc([g?.brand, g?.batchNo && `Batch ${g.batchNo}`].filter(Boolean).join(", ")), g ? dmy(nextOf.get(g.id)) : due ? `${near}${dmy(due)}` : ""].map((t) => cell(t)).join("")}</tr>`;
  const nextOf = new Map(nextOutside(p, given, today).map((n) => [n.given.id, n.due]));
  const extra = outside(p, given).map((g) => {
    const next = nextOf.get(g.id);
    return `<tr>${[esc(g.dose ? `${g.name} ${g.dose}` : g.name), dmy(g.givenOn) || "Given, date not known", esc([g.brand, g.batchNo && `Batch ${g.batchNo}`].filter(Boolean).join(", ")), next ? dmy(next) : ""].map((t) => cell(t)).join("")}</tr>`;
  });
  return [
    `<p>${who.filter(([, v]) => v).map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(v)}`).join(" &nbsp; ")}</p>`,
    `<table style="width:100%;border-collapse:collapse"><thead><tr>${["Vaccine", "Given on", "Brand and batch", "Due"].map((t) => cell(t, "th")).join("")}</tr></thead><tbody>`,
    ...rows.map((r) => line(doseName(r, rows), r.given, r.due)),
    ...extra,
    "</tbody></table>",
    "<p>Please bring this card to every visit. Due dates may change on your doctor's advice.</p>",
  ].join("");
}
