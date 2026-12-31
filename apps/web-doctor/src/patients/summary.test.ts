import assert from "node:assert/strict";
import { test } from "node:test";
import { baselineDay, changeFrom, numberIn, sinceBaseline, summaryDays, testGrid } from "./summary.ts";
import type { LabRow } from "./timeline.ts";

const lab = (at: string, name: string, value: string, unit = "%", flag: LabRow["flag"] = ""): LabRow => ({ id: at + name, at, name, value, unit, flag, note: "", fromPrescription: false });

test("one row per date, newest first, without repeats", () => {
  const v = (day: string, dx: string[]) => ({ day, complaints: ["Fever"], diagnoses: dx, investigations: [] });
  assert.deepEqual(summaryDays([v("2026-12-01", ["Flu"]), v("2026-12-10", ["HTN"]), v("2026-12-10", ["htn", "DM", " "])]), [
    { day: "2026-12-10", complaints: ["Fever"], diagnoses: ["HTN", "DM"], investigations: [] },
    { day: "2026-12-01", complaints: ["Fever"], diagnoses: ["Flu"], investigations: [] },
  ]);
});

test("only plain numbers make a trend", () => {
  assert.deepEqual(["7.8", "1,200", "1,50,000", "< 0.5", "120/80", "Positive", ""].map(numberIn), [7.8, 1200, 150000, 0.5, null, null, null]);
});

test("tests by date, with points oldest first and only in the latest unit", () => {
  const g = testGrid(
    [lab("2026-12-10", "HbA1c", "6.9", "%", "high"), lab("2026-12-10", "hba1c", "9"), lab("2026-11-01", "HbA1c", "7.8", " % "), lab("2026-10-01", "HBA1C", "62", "mmol/mol"), lab("2026-11-01", "HBsAg", "Negative", "")],
    (d) => d,
  );
  assert.deepEqual(g.days, ["2026-12-10", "2026-11-01", "2026-10-01"]);
  assert.deepEqual(g.tests.map((t) => t.name), ["HbA1c", "HBsAg"]);
  assert.equal(g.tests[0].cells["2026-12-10"].value, "6.9");
  assert.deepEqual(g.tests[0].points.map((p) => p.value), [7.8, 6.9]);
  assert.deepEqual(g.tests[1].points, []);
});

test("change from the baseline", () => {
  const c = (value: string, unit = "%") => ({ value, unit, flag: "" as const });
  const says = (a: string, b: string, ua = "%", ub = "%") => changeFrom(c(a, ua), c(b, ub)).text;
  assert.equal(says("7.8", "6.9"), "↓ 0.9 (12%)");
  assert.equal(says("1,200", "1,500"), "↑ 300 (25%)");
  assert.equal(says("0", "3"), "↑ 3");
  assert.equal(says("5", "5.0"), "same");
  assert.equal(says("Positive", "Negative", "", ""), "Positive → Negative");
  assert.equal(says("Positive", "positive", "", ""), "same");
  assert.equal(says("2", "< 0.5"), "2 → < 0.5");
  assert.equal(says("62", "7.8", "mmol/mol"), "62 mmol/mol → 7.8 %");
});

test("the newest result is compared, only when it came after the baseline", () => {
  const [t] = testGrid([lab("2026-12-10", "HbA1c", "6.9"), lab("2026-11-01", "HbA1c", "7.2"), lab("2026-10-01", "HbA1c", "7.8")], (d) => d).tests;
  assert.deepEqual(sinceBaseline(t, "2026-10-01"), { text: "↓ 0.9 (12%)", dir: "down", day: "2026-12-10" });
  assert.equal(sinceBaseline(t, "2026-12-10"), null);
  assert.equal(baselineDay(t, { hba1c: "2026-10-01" }), "2026-10-01");
  assert.equal(baselineDay(t, { hba1c: "2026-09-01" }), null);
});
