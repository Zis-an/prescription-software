import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { ageParts, ageText, birthFields, publicAge } from "./birth";

const today = "2026-12-31";
const day = (d?: Date | null) => d?.toISOString().slice(0, 10);

test("a birth date sets the years, and only a possible one is taken", () => {
  const f = birthFields({ birthDate: "2026-07-31", birthPrecision: "month" }, null, today);
  assert.deepEqual([day(f.birthDate), f.birthPrecision, f.ageYears], ["2026-07-31", "month", 0]);
  assert.equal(birthFields({ birthDate: "1990-01-01", birthPrecision: "guess" }, null, today).birthPrecision, "exact");
  for (const birthDate of ["2027-01-01", "2026-02-30", "1800-01-01", "soon"]) assert.throws(() => birthFields({ birthDate }, null, today));
});

test("an older client's years become an estimate, but do not overwrite a birth date they agree with", () => {
  const f = birthFields({ ageYears: 35 }, null, today);
  assert.deepEqual([day(f.birthDate), f.birthPrecision, f.ageYears], ["1991-12-31", "year", 35]);
  const stored = { ageYears: 2, birthDate: new Date("2024-03-12T00:00:00Z"), birthPrecision: "exact" };
  assert.deepEqual(birthFields({ ageYears: 2 }, stored, today), {});
  assert.equal(birthFields({ ageYears: 4 }, stored, today).birthPrecision, "year");
  assert.deepEqual(birthFields({}, stored, today), {});
  assert.deepEqual(birthFields({ birthDate: null }, stored, today), { ageYears: null, birthDate: null, birthPrecision: null });
});

test("public pages get the age on the prescription's day, never the birth date", () => {
  const p = publicAge({ name: "Baby", ageYears: 0, birthDate: new Date("2026-07-31T00:00:00Z"), birthPrecision: "exact" }, new Date("2026-10-01T05:00:00Z"));
  assert.deepEqual(p, { name: "Baby", ageYears: 0, ageText: "2 months 1 day" });
  assert.equal(ageText({ ageYears: 42 }, today), "42 yrs");
});

test("counts the same as the web apps", async () => {
  // A real import: ts-node would turn import() into require().
  const load = new Function("u", "return import(u)") as (u: string) => Promise<{ ageParts: typeof ageParts }>;
  const web = await load(pathToFileURL(join(__dirname, "../../../shared/age.mjs")).href);
  for (const [a, b] of [["2024-01-31", "2024-02-29"], ["2024-02-29", "2025-02-28"], ["2020-05-15", "2026-12-31"], ["2026-12-31", "2026-12-31"], ["2026-11-30", "2026-12-31"]] as const) assert.deepEqual(web.ageParts(a, b), ageParts(a, b), `${a} ${b}`);
});
