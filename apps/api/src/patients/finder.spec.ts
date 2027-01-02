import assert from "node:assert/strict";
import { test } from "node:test";
import { finderWhere, parseFinder, words } from "./finder";

const sql = (f: unknown) => finderWhere(parseFinder(f)!, "doc-1", "2026-12-31");

test("a filter is read from JSON, and only known parts are kept", () => {
  assert.equal(parseFinder(undefined), null);
  assert.equal(parseFinder('{"rules":[]}'), null);
  assert.deepEqual(parseFinder('{"any":true,"rules":[{"field":"dx","text":" Asthma ","not":true,"x":1}]}'), { any: true, rules: [{ field: "dx", not: true, text: "Asthma" }] });
});

test("a filter that makes no sense is refused, not ignored", () => {
  for (const f of ["{", "[]", '{"rules":[{"field":"password","text":"x"}]}']) assert.throws(() => parseFinder(f));
  for (const rule of [{ field: "dx" }, { field: "dx", text: " , " }, { field: "age" }, { field: "age", min: 9, max: 2 }, { field: "seen" }, { field: "seen", within: 1.5 }]) {
    assert.throws(() => parseFinder({ rules: [rule] }), JSON.stringify(rule));
  }
  assert.throws(() => parseFinder({ rules: Array(11).fill({ field: "missed" }) }));
});

test("commas mean any of them", () => assert.deepEqual(words("Napa, Ace ,,"), ["Napa", "Ace"]));

test("typed text is only ever a value, never part of the SQL", () => {
  const q = sql({ rules: [{ field: "rx", text: "x'; DROP TABLE patients; --, 50%_" }] });
  assert.ok(!q.sql.includes("DROP"));
  assert.ok(q.values.includes("% x' DROP TABLE patients %"));
  assert.ok(q.values.includes("% 50\\%\\_ %"));
  assert.ok(q.values.includes("doc-1"));
});

test("clinical names are looked for as whole words, or by their beginning with a star", () => {
  const q = sql({ rules: [{ field: "dx", text: "MI, diabet*, Vitamin-D" }] });
  for (const p of ["% MI %", "% diabet%", "% Vitamin D %"]) assert.ok(q.values.includes(p), p);
  assert.throws(() => sql({ rules: [{ field: "dx", text: "*, -" }] }));
});

test("all, any and not", () => {
  const rules = [{ field: "missed" }, { field: "sex", text: "female", not: true }];
  assert.match(sql({ rules }).sql, /IS TRUE\) AND \(\([^]*IS NOT TRUE\)/);
  assert.match(sql({ any: true, rules }).sql, /IS TRUE\) OR \(\(/);
});

test("the last days start at midnight in Bangladesh, today included", () => {
  assert.ok(sql({ rules: [{ field: "seen", within: 1 }] }).values.includes("2026-12-30T18:00:00"));
  assert.ok(sql({ rules: [{ field: "seen", within: 30 }] }).values.includes("2026-12-01T18:00:00"));
});


test("date columns count whole clinic days, and a booked visit counts on its own day", () => {
  const vax = sql({ rules: [{ field: "vaccine", text: "BCG", within: 7 }] });
  assert.match(vax.sql, /v\.given_on > \?::date - \?::int/);
  assert.ok(vax.values.includes("2026-12-31") && vax.values.includes(7));
  const seen = sql({ rules: [{ field: "seen", within: 7 }] }).sql;
  assert.match(seen, /q\.visit_date > \?::date - \?::int/);
  assert.equal(seen.split("(").length, seen.split(")").length);
});