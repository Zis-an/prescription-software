import assert from "node:assert/strict";
import { test } from "node:test";
import { ageYears, EXPORT_COLUMNS, exportRow, IDENTIFYING } from "./export";

const today = "2026-12-31";
const born = (d: string) => ({ birthDate: new Date(`${d}T00:00:00Z`), ageYears: null });

test("age is a number a spreadsheet can use", () => {
  assert.equal(ageYears(born("2026-05-31"), today), 0.6);
  assert.equal(ageYears(born("1987-01-01"), today), 39);
  assert.equal(ageYears({ birthDate: null, ageYears: 40 }, today), 40);
  assert.equal(ageYears({ birthDate: null, ageYears: null }, today), null);
});

test("a row holds only the chosen columns, and an estimated birth date is not given as known", () => {
  const p = { patientNo: 7, name: "Rahim", ...born("1987-01-01"), birthPrecision: "year", allergies: ["A", "B"], prescriptions: [{ diagnosis: "X\nY", chiefComplaint: null, lines: [{ brand: "Napa", strength: "500 mg" }] }] };
  const row = (c: Parameters<typeof exportRow>[0]) => exportRow(c, p as never, null, today);
  assert.deepEqual(row(["allergies", "diagnosis", "medicines", "lastVisit"]), ["A; B", "X; Y", "Napa 500 mg", null]);
  assert.deepEqual(row(["patientId", "birthDate"]), ["P000007", null]);
  assert.ok(IDENTIFYING.every((c) => EXPORT_COLUMNS.includes(c)));
});
