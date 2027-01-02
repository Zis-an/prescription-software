import assert from "node:assert/strict";
import { test } from "node:test";
import { hourText, kept, rangeDays, stepLabel, tables, toCsv, toHtml, type Advanced } from "./advanced.ts";

const none = { seen: 0, missed: 0, cancelled: 0, open: 0 };
const report = (o: Partial<Advanced> = {}): Advanced => ({
  from: "2027-01-01", to: "2027-01-02", before: { from: "2026-12-30", to: "2026-12-31" }, unit: "day",
  now: { prescriptions: 2, patients: 2, medicines: 5, income: 1000 }, earlier: { prescriptions: 0, patients: 0, income: 0 },
  steps: [{ from: "2027-01-01", to: "2027-01-01", prescriptions: 2, income: 1000 }],
  people: { first: 1, returning: 1, ages: [] }, topComplaints: [], topDiagnoses: [], topTests: [], topMedicines: [],
  hours: [{ day: 6, hour: 18, n: 2 }], followUps: none, appointments: none, chambers: [], ...o,
});

test("ranges end today and hold whole days", () => {
  assert.deepEqual(rangeDays("7d", "2027-01-01"), { from: "2026-12-26", to: "2027-01-01" });
  assert.deepEqual(rangeDays("12m", "2027-01-01"), { from: "2026-01-02", to: "2027-01-01" });
  assert.deepEqual(rangeDays("3m", "2026-05-31"), { from: "2026-03-01", to: "2026-05-31" });
});

test("hours and cut months read as a person says them", () => {
  assert.deepEqual([0, 9, 12, 18].map(hourText), ["12 am", "9 am", "12 pm", "6 pm"]);
  assert.equal(stepLabel("month", { from: "2026-02-01", to: "2026-02-28" }), "Feb 2026");
  assert.equal(stepLabel("month", { from: "2026-02-10", to: "2026-02-28" }), "10–28 Feb");
  assert.equal(stepLabel("month", { from: "2027-01-01", to: "2027-01-01" }), "1 Jan");
});

test("kept follow-ups count only days that have come", () => {
  assert.equal(kept({ seen: 3, missed: 1, cancelled: 5, open: 9 }), 75);
  assert.equal(kept({ ...none, open: 4 }), null);
});

test("empty lists are left out; without visit fees there is no money", () => {
  const titles = tables(report()).map((t) => t.title);
  assert.ok(!titles.includes("Most common complaints") && titles.includes("Busiest days"));
  const free = tables(report({ now: { prescriptions: 2, patients: 2, medicines: 5, income: null } }));
  assert.ok(!JSON.stringify(free).includes("Tk"));
});

test("typed names cannot run in Excel or in the print", () => {
  const list = tables(report({ topComplaints: [{ name: '=HYPERLINK("x")', count: 1 }, { name: "<img src=x>", count: 1 }] }));
  const csv = toCsv("Report", list);
  assert.ok(csv.startsWith("\uFEFF") && csv.includes(`"'=HYPERLINK(""x"")",1`));
  assert.ok(!toHtml("x", list).includes("<img"));
});
