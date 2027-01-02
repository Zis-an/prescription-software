import assert from "node:assert/strict";
import { test } from "node:test";
import type { Line, Medicine, Repeat } from "./api.ts";
import { doseNow, everyText, isStopped, lineText, logHtml, overview, overviewText, sameTest, startedOn, testsDue, type Result } from "./log.ts";

const line = (day: string, o: Partial<Line> = {}): Line => ({ id: day, day, stopped: false, dose: null, effect: null, sideEffects: null, note: null, testsDone: [], ...o });
const med = (entries: Line[], tests: Repeat[] = [], o: Partial<Medicine> = {}): Medicine => ({ id: "m", name: "Methotrexate", reason: null, tests, doctor: { id: "d", fullName: "Dr. A" }, entries, ...o });
const lab = (name: string, day: string, value = "30", unit = "U/L"): Result => ({ name, day, value, unit });
const sgpt: Repeat = { name: "SGPT", every: 3, unit: "months" };
const today = "2027-01-01";

test("each line says what happened to the dose", () => {
  const m = med([line("2026-01-05", { dose: "10 mg" }), line("2026-02-05", { dose: "15 mg" }), line("2026-03-05", { dose: "15mg" }), line("2026-04-05"), line("2026-05-05", { stopped: true }), line("2026-06-05")]);
  assert.deepEqual(m.entries.map((_, i) => lineText(m, i)), ["Started 10 mg", "10 mg → 15 mg", "15 mg, same", "15mg, same", "Stopped", "Started again 15mg"]);
  assert.equal(doseNow(m), "15mg");
});

test("2.5 mg and 25 mg are different doses", () => {
  const m = med([line("2026-01-05", { dose: "2.5 mg" }), line("2026-02-05", { dose: "25 mg" })]);
  assert.equal(lineText(m, 1), "2.5 mg → 25 mg");
});

test("stopped and started again counts from the new start", () => {
  const m = med([line("2026-01-05"), line("2026-02-05", { stopped: true })]);
  assert.deepEqual([isStopped(m), startedOn(m)], [true, "2026-01-05"]);
  const again = med([...m.entries, line("2026-11-01")]);
  assert.deepEqual([isStopped(again), startedOn(again)], [false, "2026-11-01"]);
});

test("a test never done is due one gap after the start", () => {
  const [t] = testsDue(med([line("2026-09-20")], [sgpt]), [], today);
  assert.deepEqual([t.due, t.state, t.last], ["2026-12-20", "late", undefined]);
});

test("a recorded result or a ticked test moves the due day; the newest one counts", () => {
  const m = med([line("2026-01-05"), line("2026-11-10", { testsDone: ["SGPT"] })], [sgpt]);
  assert.equal(testsDue(m, [], today)[0].due, "2027-02-10");
  const [t] = testsDue(m, [lab("SGPT (ALT)", "2026-12-15"), lab("SGPT", "2026-10-01")], today);
  assert.deepEqual([t.due, t.state, t.last], ["2027-03-15", "ok", { day: "2026-12-15", result: "30 U/L" }]);
});

test("a result with a date in the future does not hide a late test", () => {
  assert.equal(testsDue(med([line("2026-01-05")], [sgpt]), [lab("SGPT", "2027-10-01")], today)[0].state, "late");
});

test("a test from long before the start does not make it late at once", () => {
  const [t] = testsDue(med([line("2026-12-30")], [sgpt]), [lab("SGPT", "2024-01-01")], today);
  assert.deepEqual([t.due, t.state], ["2027-03-30", "ok"]);
});

test("due today is not late; two weeks ahead it shows as due soon", () => {
  const due = (start: string) => testsDue(med([line(start)], [{ name: "CBC", every: 4, unit: "weeks" }]), [], today)[0];
  assert.deepEqual([due("2026-12-04").due, due("2026-12-04").state], ["2027-01-01", "soon"]);
  assert.equal(due("2026-12-03").state, "late");
  assert.equal(due("2026-12-18").state, "soon");
  assert.equal(due("2026-12-19").state, "ok");
});

test("a stopped medicine asks for no tests", () => {
  assert.deepEqual(testsDue(med([line("2026-01-05"), line("2026-02-05", { stopped: true })], [sgpt]), [], today), []);
});

test("test names match by their other spelling, not by half of it", () => {
  for (const [a, b] of [["SGPT", "sgpt (ALT)"], ["ALT", "SGPT (ALT)"], ["S.G.P.T.", "SGPT"], ["Urine R/E", "Urine RE"]]) assert.ok(sameTest(a, b), `${a} = ${b}`);
  for (const [a, b] of [["Glucose (fasting)", "Glucose (random)"], ["CBC", "CRP"], ["T3", "FT3"], ["", ""], ["Creatinine", "Creatinine clearance"]]) assert.ok(!sameTest(a, b), `${a} ≠ ${b}`);
});

test("the button says the most urgent thing", () => {
  const late = med([line("2026-01-05")], [sgpt]);
  assert.equal(overviewText(overview([late], [], today)), "Long-term: 1 test late");
  assert.equal(overviewText(overview([med([line("2026-12-30")], [sgpt])], [], today)), "Long-term: 1");
  assert.equal(overviewText(overview([], [], today)), "Long-term medicines");
  assert.equal(everyText({ name: "x", every: 1, unit: "months" }), "every month");
});

test("the printed log escapes what was typed", () => {
  const html = logHtml([["Name", "A <b>"]], [med([line("2026-01-05", { dose: "<img src=x>", note: "a & b" })], [sgpt])], [], today);
  assert.ok(!html.includes("<img") && html.includes("A &lt;b&gt;") && html.includes("a &amp; b") && html.includes("05/04/2026"));
});
