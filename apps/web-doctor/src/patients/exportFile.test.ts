import assert from "node:assert/strict";
import { test } from "node:test";
import { COLUMNS, FIRST_CHOICE, GROUPS, IDENTIFYING, toCsv } from "./exportFile.ts";

test("nothing that names the patient is chosen at first, and every column is offered once", () => {
  assert.ok(!FIRST_CHOICE.some((c) => IDENTIFYING.includes(c)));
  assert.deepEqual(GROUPS.flatMap((g) => g.columns).sort(), Object.keys(COLUMNS).sort());
});

test("the file opens in Excel: Bangla mark, quotes, a mobile's first 0", () => {
  const csv = toCsv(["name", "phone", "weightKg"], [['রহিম "R", Jr', "+8801711000000", 60.5], ["B", null, null]]);
  assert.equal(csv, '\uFEFFNo.,Name,Mobile,Weight (kg)\r\n1,"রহিম ""R"", Jr",01711-000000,60.5\r\n2,B,,\r\n');
});

test("typed text cannot run as a formula", () => {
  for (const bad of ["=1+1", "+1", "-1", "@SUM(A1)", " =1"]) assert.ok(toCsv(["name"], [[bad]]).includes(`1,'${bad}`), bad);
});
