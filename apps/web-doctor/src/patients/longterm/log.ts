/**
 * Disease-control log: what a long-term medicine's lines say, and which of its
 * tests are due. How often a test is repeated is set by the doctor for each
 * patient; nothing medical is built in. Pure, see log.test.ts.
 */

import type { LabRow } from "../timeline.ts";
import { add } from "../vaccines/schedule.ts";
import type { Line, LineFields, Medicine, Repeat } from "./api.ts";

/** What changing a line sends: the server refuses fields it does not take, and `id` is one. */
export function lineFields({ id: _id, ...fields }: LineFields & { id?: string }): LineFields {
  return fields;
}

/** A test is shown as due this many days ahead. */
const SOON = 14;

export type TestState = "late" | "soon" | "ok";
export type TestDue = Repeat & {
  due: string;
  state: TestState;
  /** The newest day it was done; its result when one is recorded. */
  last?: { day: string; result: string };
};
/** What is needed of a lab result (timeline.ts labRows, with its day). */
export type Result = Pick<LabRow, "name" | "value" | "unit"> & { day: string };

export const isStopped = (m: Medicine) => !!m.entries[m.entries.length - 1]?.stopped;

/** The start of the present course: the first line, or the one after the last stop. */
export function startedOn(m: Medicine): string {
  const stop = m.entries.map((e) => e.stopped).lastIndexOf(true);
  return (m.entries[isStopped(m) ? 0 : stop + 1] ?? m.entries[0]).day;
}

/** The last dose written. A line without one means the dose stayed. */
export const doseNow = (m: Medicine): string => [...m.entries].reverse().find((e) => e.dose)?.dose ?? "";

/** What a line did to the medicine: "Started 10 mg", "10 mg → 15 mg", "Stopped". */
export function lineText(m: Medicine, i: number): string {
  const e = m.entries[i];
  if (e.stopped) return "Stopped";
  const before = m.entries.slice(0, i);
  const was = [...before].reverse().find((b) => b.dose)?.dose ?? "";
  if (!i) return `Started${e.dose ? ` ${e.dose}` : ""}`;
  if (before[i - 1].stopped) return `Started again${e.dose || was ? ` ${e.dose || was}` : ""}`;
  if (!e.dose || sameDose(e.dose, was)) return was ? `${was}, same` : "Same dose";
  return was ? `${was} → ${e.dose}` : e.dose;
}

/** Only spaces and capitals are overlooked: "2.5 mg" is not "25 mg". */
const sameDose = (a: string, b: string) => a.replace(/\s+/g, "").toLowerCase() === b.replace(/\s+/g, "").toLowerCase();
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
const same = (a: string, b: string) => plain(a) === plain(b);

/**
 * "SGPT" is the same test as "SGPT (ALT)" and "S.G.P.T."; "Glucose (fasting)" is
 * not "Glucose (random)". Strict on purpose: a wrong match would hide a late test.
 */
export function sameTest(a: string, b: string): boolean {
  if (!plain(a) || !plain(b)) return false;
  if (same(a, b)) return true;
  const parts = (s: string) => /^([^()]+)\(([^()]+)\)\s*$/.exec(s.trim())?.slice(1) ?? null;
  const [pa, pb] = [parts(a), parts(b)];
  if (!pa === !pb) return false;
  const [whole, pair] = pa ? [b, pa] : [a, pb!];
  return pair.some((p) => same(p, whole));
}

/** The tests of a medicine with the day each is due; none once it is stopped. Latest first. */
export function testsDue(m: Medicine, results: readonly Result[], today: string): TestDue[] {
  if (isStopped(m)) return [];
  const since = startedOn(m);
  return m.tests
    .map((t): TestDue => {
      const gap = t.unit === "weeks" ? { days: t.every * 7 } : { months: t.every };
      const found = results.filter((r) => r.day && r.day <= today && sameTest(r.name, t.name)).map((r) => ({ day: r.day, result: [r.value, r.unit].filter(Boolean).join(" ") }));
      const ticked = m.entries.filter((e) => e.day <= today && e.testsDone.some((n) => sameTest(n, t.name))).map((e) => ({ day: e.day, result: "" }));
      // Of one day, the one with a result is shown.
      const last = [...found, ...ticked].reduce<TestDue["last"]>((best, x) => (!best || x.day > best.day ? x : best), undefined);
      // A test from long before the medicine does not count: the first one is then due one gap after the start.
      const byLast = last && add(last.day, gap);
      const due = byLast && byLast >= since ? byLast : add(since, gap);
      return { ...t, due, state: due < today ? "late" : due <= add(today, { days: SOON }) ? "soon" : "ok", ...(last ? { last } : {}) };
    })
    .sort((a, b) => a.due.localeCompare(b.due));
}

export const everyText = (t: Repeat) => (t.every === 1 ? `every ${t.unit.slice(0, -1)}` : `every ${t.every} ${t.unit}`);

/** For the button beside the patient's name. */
export function overview(list: readonly Medicine[], results: readonly Result[], today: string): { active: number; late: number; soon: number } {
  const due = list.flatMap((m) => testsDue(m, results, today));
  return { active: list.filter((m) => !isStopped(m)).length, late: due.filter((t) => t.state === "late").length, soon: due.filter((t) => t.state === "soon").length };
}

/** "Long-term medicines", "Long-term: 2", "Long-term: 1 test late". */
export function overviewText(o: { active: number; late: number; soon: number }): string {
  const tests = (n: number) => `${n} ${n === 1 ? "test" : "tests"}`;
  if (o.late) return `Long-term: ${tests(o.late)} late`;
  if (o.soon) return `Long-term: ${tests(o.soon)} due soon`;
  return o.active ? `Long-term: ${o.active}` : "Long-term medicines";
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dmy = (d: string) => `<span style="white-space:nowrap">${d.split("-").reverse().join("/")}</span>`;

/** The log on the doctor's letterhead. Medicines being taken come first. */
export function logHtml(who: Array<[string, string]>, list: readonly Medicine[], results: readonly Result[], today: string): string {
  const cell = (t: string, tag = "td") => `<${tag} style="border:1px solid #999;padding:3px 6px;text-align:left;vertical-align:top">${t}</${tag}>`;
  const row = (e: Line, m: Medicine, i: number) =>
    `<tr>${[dmy(e.day), esc(lineText(m, i)), esc(e.effect), esc(e.sideEffects), esc([e.testsDone.length && `Tests: ${e.testsDone.join(", ")}`, e.note].filter(Boolean).join(". "))].map((t) => cell(t)).join("")}</tr>`;
  return [
    `<p>${who.filter(([, v]) => v).map(([k, v]) => `<strong>${esc(k)}:</strong> ${esc(v)}`).join(" &nbsp; ")}</p>`,
    ...inOrder(list).map((m) => {
      const due = testsDue(m, results, today);
      return [
        `<p><strong>${esc(m.name)}</strong>${m.reason ? ` for ${esc(m.reason)}` : ""}${isStopped(m) ? " (stopped)" : ""}</p>`,
        `<table style="width:100%;border-collapse:collapse"><thead><tr>${["Date", "Dose", "Effect", "Side effects", "Note"].map((t) => cell(t, "th")).join("")}</tr></thead><tbody>`,
        ...m.entries.map((e, i) => row(e, m, i)),
        "</tbody></table>",
        due.length ? `<p>Next tests: ${due.map((t) => `${esc(t.name)} ${dmy(t.due)}`).join(", ")}</p>` : "",
      ].join("");
    }),
  ].join("");
}

/** Medicines being taken first, then the stopped ones. */
export const inOrder = (list: readonly Medicine[]) => [...list.filter((m) => !isStopped(m)), ...list.filter(isStopped)];
