import assert from "node:assert/strict";
import { test } from "node:test";
import { asPlanFeatures } from "../billing/plan-features";
import { beforeOf, outcomes, rangeOf, steps, sumBy } from "./advanced";

const today = "2027-01-15";

test("a range is real days, in order, not in the future and at most a year", () => {
  assert.deepEqual(rangeOf("2026-01-01", "2027-01-01", today), { from: "2026-01-01", to: "2027-01-01" });
  for (const [a, b] of [["", "2026-01-01"], ["2026-02-30", "2026-03-01"], ["2026-03-02", "2026-03-01"], ["2027-01-01", "2027-01-16"], ["2025-01-01", "2026-12-31"]]) assert.equal(typeof rangeOf(a, b, today), "string", `${a} ${b}`);
});

test("it is compared with as many days before", () => {
  assert.deepEqual(beforeOf({ from: "2027-01-01", to: "2027-01-07" }), { from: "2026-12-25", to: "2026-12-31" });
});

test("steps cover the range without gaps, cut at its ends", () => {
  assert.equal(steps({ from: "2027-01-01", to: "2027-01-07" }).list.length, 7);
  const weeks = steps({ from: "2026-11-02", to: "2026-12-31" });
  assert.equal(weeks.unit, "week");
  assert.deepEqual(weeks.list.slice(0, 2), [{ from: "2026-11-02", to: "2026-11-06" }, { from: "2026-11-07", to: "2026-11-13" }]);
  assert.equal(weeks.list.at(-1)!.to, "2026-12-31");
  const months = steps({ from: "2026-01-15", to: "2027-01-14" });
  assert.deepEqual([months.unit, months.list.length], ["month", 13]);
  assert.deepEqual(months.list[1], { from: "2026-02-01", to: "2026-02-28" });
});

test("days are summed into their step", () => {
  assert.deepEqual(sumBy([{ from: "2027-01-01", to: "2027-01-02" }, { from: "2027-01-03", to: "2027-01-04" }], [{ day: "2027-01-02", n: 3 }, { day: "2027-01-03", n: 4 }, { day: "2027-01-04", n: 1 }]), [3, 5]);
});

test("a booking left open on a past day was missed", () => {
  const rows = [["confirmed", "2027-01-10"], ["confirmed", today], ["followup", "2027-01-10"], ["completed", "2027-01-10"], ["no_show", "2027-01-10"], ["cancelled", "2027-01-10"]].map(([status, day]) => ({ status, day, n: 1 }));
  assert.deepEqual(outcomes(rows, today), { seen: 2, missed: 2, cancelled: 1, open: 1 });
});

test("a plan stored before advanced reports does not get them by itself", () => {
  const old = asPlanFeatures({ helper: false });
  assert.deepEqual([old.advancedReports, old.print, old.helper], [false, true, false]);
  assert.equal(asPlanFeatures({ advancedReports: true }).advancedReports, true);
});
