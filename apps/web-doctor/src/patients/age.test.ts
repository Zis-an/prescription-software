import assert from "node:assert/strict";
import { test } from "node:test";
import { ageInput, ageParts, ageText, ageYearsOf, parseAge, todayBd } from "../../../shared/age.mjs";

const T = "2026-12-31";
const read = (s: string) => {
  const b = parseAge(s, T);
  return b && [b.birthDate, b.birthPrecision, ageText(b, T)];
};

test("reads what staff type", () => {
  assert.deepEqual(read("35"), ["1991-12-31", "year", "35 y"]);
  assert.deepEqual(read("5m"), ["2026-07-31", "month", "5 m"]);
  assert.deepEqual(read("2y 3m"), ["2024-09-30", "month", "2 y 3 m"]);
  assert.deepEqual(read("2 years and 3 months"), read("2y3m"));
  assert.deepEqual(read("1.5y"), read("1y 6m"));
  assert.deepEqual(read("12d"), ["2026-12-19", "day", "12 d"]);
  assert.deepEqual(read("3 weeks"), read("21 days"));
  assert.deepEqual(read("৫ মাস"), read("5m"));
  assert.deepEqual(read("৩৫"), read("35"));
  assert.deepEqual(read("12/03/2024"), ["2024-03-12", "exact", "2 y 9 m"]);
  assert.deepEqual(read("2024-3-12"), read("12.03.2024"));
  assert.deepEqual(read("0"), ["2026-12-31", "year", "under 1 y"]);
});

test("refuses what is not an age, instead of guessing", () => {
  for (const s of ["", "abc", "5x", "5m old", "131", "2000", "31/02/2024", "01/01/2027", "1.5m", "2y 3y", "-4", "13/2024", "200y"]) assert.equal(parseAge(s, T), null, s);
});

test("an age grows with time, and is never more exact than it was given", () => {
  const baby = parseAge("5m", T)!;
  assert.equal(ageText(baby, "2027-01-31"), "6 m");
  assert.equal(ageText(baby, "2028-01-31"), "1 y 6 m");
  assert.equal(ageYearsOf({ ageYears: 0, ...baby }, "2028-01-31"), 1);
  const child = parseAge("3", T)!;
  assert.equal(ageText(child, "2027-06-30"), "3 y");
  assert.equal(ageText({ birthDate: "2026-10-01", birthPrecision: "exact" }, T), "2 m 30 d");
  assert.equal(ageText({ birthDate: "2026-12-30" }, T, "long"), "1 day");
  // A prescription dated before the birth date was known.
  assert.equal(ageText({ birthDate: T }, "2026-01-01"), "0 d");
});

test("a patient saved before birth dates keeps the stored years", () => {
  assert.equal(ageText({ ageYears: 42 }, T), "42 y");
  assert.equal(ageText({ ageYears: null }, T), "");
  assert.equal(ageText(null), "");
  assert.equal(ageYearsOf({ ageYears: 42 }), 42);
});

test("what the edit box shows reads back as the same age", () => {
  for (const s of ["35", "5m", "2y 3m", "12d", "12/03/2024", "0", "2y", "0d"]) {
    const b = parseAge(s, T)!;
    const again = parseAge(ageInput(b, T), T)!;
    assert.equal(ageText(again, T), ageText(b, T), s);
  }
});

test("month ends and leap days", () => {
  assert.deepEqual(ageParts("2024-01-31", "2024-02-29"), { y: 0, m: 1, d: 0 });
  assert.deepEqual(ageParts("2024-02-29", "2025-02-28"), { y: 1, m: 0, d: 0 });
  assert.equal(todayBd(Date.parse("2026-12-31T19:00:00Z")), "2027-01-01");
});
