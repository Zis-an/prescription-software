import assert from "node:assert/strict";
import { test } from "node:test";
import { add, cardHtml, cautions, CHILD, coursesFor, isEarlyMr, MR_EARLY, nextOutside, outside, schedule, type Given, type Person } from "./schedule.ts";

const g = (o: Partial<Given>): Given => ({ id: Math.random().toString(), code: null, name: "", dose: null, givenOn: null, nextOn: null, brand: null, batchNo: null, place: null, note: null, doctor: { id: "d", fullName: "Dr. A" }, ...o });
const baby = (birthDate: string, birthPrecision = "exact"): Person => ({ sex: "male", ageYears: 0, birthDate, birthPrecision });
const today = "2026-12-31";
const row = (p: Person, given: Given[], code: string, dose: number) => schedule(p, given, today).find((r) => r.code === code && r.dose === dose)!;

test("months keep to the calendar", () => {
  assert.equal(add("2026-08-31", { months: 6 }), "2027-02-28");
  assert.equal(add("2026-01-01", { days: 42 }), "2026-02-12");
});

test("a new baby: BCG now, the rest on its day", () => {
  const p = baby("2026-12-31");
  assert.deepEqual([row(p, [], "bcg", 1).state, row(p, [], "bcg", 1).due], ["now", "2026-12-31"]);
  assert.deepEqual(["penta", "opv", "pcv", "fipv"].map((c) => row(p, [], c, 1).due), Array(4).fill("2027-02-11"));
  assert.equal(row(p, [], "penta", 3).due, "2027-04-08");
  assert.equal(row(p, [], "mr", 1).due, "2027-09-30");
  assert.equal(row(p, [], "tcv", 1).due, "2028-03-31");
});

test("a late first dose moves the next one, and the next waits until the first is given", () => {
  const p = baby("2026-08-01");
  assert.equal(row(p, [], "penta", 1).state, "late");
  assert.equal(row(p, [], "penta", 2).state, "waits");
  // 75 days old with none given: dose 3 is not dated before dose 2 can be.
  assert.deepEqual([1, 2, 3].map((n) => row(baby("2026-10-17"), [], "penta", n).state), ["late", "waits", "waits"]);
  const given = [g({ code: "penta", dose: 1, givenOn: "2026-12-20" })];
  assert.deepEqual([row(p, given, "penta", 2).due, row(p, given, "penta", 2).state], ["2027-01-17", "next"]);
  assert.equal(row(p, given, "penta", 3).state, "waits");
  // Dose 1 given late, at 75 days: dose 3 comes 4 weeks after dose 2 is expected, not at 14 weeks.
  const q = baby("2026-10-17");
  const late = [g({ code: "penta", dose: 1, givenOn: today })];
  assert.deepEqual([row(q, late, "penta", 2).due, row(q, late, "penta", 3).due], ["2027-01-28", "2027-02-25"]);
  // Nothing given yet: doses still to come keep their gaps, counted from today.
  assert.ok([1, 2, 3].map((n) => row(q, [], "penta", n)).every((r, i, all) => !i || !r.due || !all[i - 1].due || r.due > all[i - 1].due!));
});

test("the doctor's own next date is used", () => {
  assert.equal(row(baby("2026-08-01"), [g({ code: "penta", dose: 1, givenOn: "2026-12-20", nextOn: "2027-02-01" })], "penta", 2).due, "2027-02-01");
});

test("an age in years gives no due dates; no date is made up", () => {
  const p: Person = { ...baby("2024-12-31", "year"), ageYears: 2 };
  assert.ok(schedule(p, [], today).every((r) => !r.due && (r.state === "open" || r.state === "waits")));
});

test("each patient sees only what concerns them", () => {
  const who = (sex: string, ageYears: number, given: Given[] = []) => [...new Set(coursesFor({ sex, ageYears }, given).map((d) => d.code))];
  assert.equal(who("male", 1).length, new Set(CHILD.map((d) => d.code)).size);
  assert.deepEqual([who("male", 40), who("female", 30), who("female", 10), who("female", 60), who("male", 10)], [[], ["td"], ["hpv"], [], []]);
  assert.deepEqual(who("male", 40, [g({ code: "hepb", dose: 1 })]), ["hepb"]);
});

test("tetanus: 28 days, 6 months, 1 year, 1 year", () => {
  const p: Person = { sex: "Female", ageYears: 25 };
  const due = (dose: number) => row(p, [g({ code: "td", dose: dose - 1, givenOn: "2026-12-01" })], "td", dose).due;
  assert.equal(row(p, [], "td", 1).state, "open");
  assert.deepEqual([2, 3, 4, 5].map(due), ["2026-12-29", "2027-06-01", "2027-12-01", "2027-12-01"]);
});

test("a dose given on an unknown day is given, and the next has no made-up date", () => {
  const rows = schedule({ sex: "female", ageYears: 25 }, [g({ code: "td", dose: 1 })], today);
  assert.deepEqual([rows[0].state, rows[1].state, rows[1].due], ["given", "open", undefined]);
});

test("other vaccines: the next date holds until a later dose", () => {
  const p: Person = { sex: "male", ageYears: 40 };
  const flu = g({ name: "Influenza", givenOn: "2025-11-01", nextOn: "2026-11-01" });
  assert.equal(outside(p, [flu]).length, 1);
  assert.equal(nextOutside(p, [flu], today)[0].state, "late");
  assert.equal(nextOutside(p, [flu, g({ name: "influenza", givenOn: "2026-12-01" })], today).length, 0);
});

test("typed text on the card is text", () => {
  const html = cardHtml({ sex: "male", ageYears: 40 }, [["Name", "<b>R</b>"]], [g({ name: "<img src=x>", batchNo: "A&1", givenOn: "2026-12-01" })], today);
  assert.ok(!html.includes("<img") && html.includes("&lt;b&gt;R") && html.includes("Batch A&amp;1") && html.includes("01/12/2026"));
});

test("MR in an outbreak, before 9 months, is extra: dose 1 stays due", () => {
  const p = baby("2026-05-01");
  assert.deepEqual([isEarlyMr(p, { code: "mr", dose: 1 }, "2027-01-31"), isEarlyMr(p, { code: "mr", dose: 1 }, "2027-02-01"), isEarlyMr(p, { code: "mr", dose: 1 }, null)], [true, false, false]);
  const at = (givenOn: string) => [g({ ...MR_EARLY, givenOn })];
  assert.deepEqual([row(p, at("2026-11-10"), "mr", 1).state, row(p, at("2026-11-10"), "mr", 1).due], ["next", "2027-02-01"]);
  // Given days before 9 months: 4 weeks are kept.
  const q = baby("2026-04-10");
  assert.equal(row(q, at("2026-12-30"), "mr", 1).due, "2027-01-27");
  assert.equal(outside(p, at("2026-11-10")).length, 1);
  assert.match(cautions(p, [g({ code: "mr", dose: 1, givenOn: "2026-11-10" })])[0], /extra dose/);
  // An age in months is not exact: only a dose that is surely early is called so.
  assert.deepEqual(["2027-01-20", "2026-11-10"].map((on) => isEarlyMr(baby("2026-05-01", "month"), { code: "mr", dose: 1 }, on)), [false, true]);
});

test("doses given too soon and courses started late are pointed out", () => {
  const p = baby("2026-01-01");
  const penta = (dose: number, givenOn: string) => g({ code: "penta", dose, givenOn });
  assert.deepEqual(cautions(p, [penta(1, "2026-02-12"), penta(2, "2026-03-12"), penta(3, "2026-04-09")]), []);
  assert.match(cautions(p, [penta(1, "2026-02-11")])[0], /lowest age, 6 weeks/);
  assert.match(cautions(p, [penta(1, "2026-02-12"), penta(2, "2026-03-11")])[0], /sooner than 4 weeks after dose 1/);
  // Typhoid of the 2025 campaign, from 9 months, is a good dose.
  assert.deepEqual(cautions(baby("2025-01-15"), [g({ code: "tcv", dose: 1, givenOn: "2025-10-20" })]), []);
  const late = baby("2025-06-01");
  assert.match(cautions(late, [penta(1, "2026-07-01")])[0], /0, 1 and 6 months/);
  assert.match(cautions(late, [g({ code: "pcv", dose: 1, givenOn: "2026-07-01" })])[0], /2 doses/);
  assert.match(cautions(baby("2024-06-01"), [g({ code: "pcv", dose: 1, givenOn: "2026-07-01" })])[0], /1 dose /);
  assert.match(cautions({ sex: "female", ageYears: 9, birthDate: "2017-12-01", birthPrecision: "exact" }, [g({ code: "hpv", dose: 1, givenOn: "2026-11-01" })])[0], /9 years/);
});
