import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_AGE, people } from "./people";

test("each patient is in one age group and is either new or returning", () => {
  const p = people([
    { returning: false, sex: "female", age: 4, n: 2 },
    { returning: true, sex: "male", age: 5, n: 1 },
    { returning: true, sex: "f", age: 60, n: 3 },
    { returning: false, sex: null, age: null, n: 1 },
    { returning: false, sex: "others", age: 59, n: 1 },
  ]);
  assert.deepEqual([p.first, p.returning], [4, 4]);
  const row = (label: string) => p.ages.find((a) => a.label === label);
  assert.deepEqual(row("0–4"), { label: "0–4", female: 2, male: 0, other: 0 });
  assert.deepEqual(row("5–17"), { label: "5–17", female: 0, male: 1, other: 0 });
  assert.equal(row("40–59")!.other, 1);
  assert.equal(row("60+")!.female, 3);
  assert.equal(row(NO_AGE)!.other, 1);
});

test("a period without patients has every group at zero", () => {
  const p = people([]);
  assert.equal(p.ages.length, 6);
  assert.ok(p.ages.every((a) => a.female + a.male + a.other === 0));
});
