import assert from "node:assert/strict";
import { test } from "node:test";
import { newRule, problem, readFilter, toFilter, typing } from "./finder.ts";

test("a half-filled rule waits, and does not stop the others", () => {
  assert.equal(toFilter(false, [newRule("dx"), newRule("age")]), null);
  assert.deepEqual(toFilter(true, [newRule("dx"), { field: "rx", text: " Napa " }]), { any: true, rules: [{ field: "rx", text: "Napa" }] });
});

test("each kind of rule says what it still needs", () => {
  assert.equal(problem({ field: "age", min: 0 }), "");
  assert.notEqual(problem({ field: "age", min: 9, max: 2 }), "");
  assert.notEqual(problem({ field: "dx", text: " , " }), "");
  assert.notEqual(problem({ field: "dx", text: "*" }), "");
  assert.notEqual(problem({ field: "sex" }), "");
  assert.equal(problem(newRule("seen")), "");
  assert.equal(problem(newRule("missed")), "");
});

test("a filter in the address is read back, and nonsense is not", () => {
  const f = { any: true as const, rules: [{ field: "dx" as const, text: "Asthma", not: true as const, within: 90 }] };
  assert.deepEqual(readFilter(JSON.stringify(f)), f);
  for (const raw of [null, "", "{", "5", '{"rules":[{"field":"toString","text":"x"}]}', '{"rules":[null]}']) assert.equal(readFilter(raw), null);
});

test("a suggestion replaces only the word being typed", () => {
  assert.deepEqual(typing("Na"), { before: "", word: "Na" });
  assert.deepEqual(typing("Napa, Ac"), { before: "Napa, ", word: "Ac" });
});
