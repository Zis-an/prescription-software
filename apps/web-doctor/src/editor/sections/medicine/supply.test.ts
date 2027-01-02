import assert from "node:assert/strict";
import { test } from "node:test";
import type { RxLine } from "../../content.ts";
import { unitChoices } from "./dose.ts";
import { needsRoute, routeBn, ROUTES, routesFor, supplyBn, supplyCount, supplyText } from "./supply.ts";

const line = (x: Partial<RxLine> = {}): RxLine => ({ brand: "Napa", generic: "Paracetamol", form: "tab", strength: "500 mg", dose: "1+0+1", unit: "tablet", timing: "after_food", duration: "7d", doseSource: "manual", confirmed: true, ...x });
const n = (x: Partial<RxLine>) => supplyCount(line(x))?.n ?? null;
const step = (x: object = {}) => ({ joiner: "এরপর", dose: "1+0+0", unit: "tablet", timing: "", duration: "7d", ...x });

test("offers tab and cap as units and counts them", () => {
  assert.deepEqual(unitChoices("tab", "tablet"), ["tablet", "tab", "cap"]);
  assert.deepEqual(unitChoices("cap", "cap"), ["capsule", "tablet", "tab", "cap"]);
  assert.deepEqual(unitChoices("tab", "sachet"), ["tablet", "tab", "cap", "sachet"]);
  assert.equal(supplyText(line({ unit: "tab", supply: "auto" })), "14 tab");
  assert.equal(supplyText(line({ unit: "cap", supply: "auto" })), "14 cap");
});

test("counts tablets for the days written", () => {
  assert.equal(n({}), 14);
  assert.equal(n({ dose: "1+1+1", duration: "2w" }), 42);
  assert.equal(n({ dose: "1", duration: "1m" }), 30);
  assert.equal(n({ dose: "½+0+½", duration: "7d" }), 7);
  // Seven half tablets are bought as four.
  assert.equal(n({ dose: "½+0+0", duration: "7d" }), 4);
  assert.equal(n({ dose: "1½+0+0", duration: "3d" }), 5);
  assert.equal(n({ dose: "⅓+⅓+⅓", duration: "3d" }), 3);
});

test("a part-used ampoule counts as a whole one", () => {
  assert.equal(n({ form: "inj", unit: "amp", dose: "½+0+½", duration: "3d" }), 6);
});

test("later doses add up; an alternative does not", () => {
  assert.equal(n({ steps: [step()] }), 21);
  assert.equal(n({ steps: [step({ dose: "", duration: "" })] }), 14);
  assert.equal(n({ steps: [step({ joiner: "অথবা" })] }), null);
  assert.equal(n({ steps: [step({ duration: "" })] }), null);
  assert.equal(n({ steps: [step({ med: { brand: "Ace", generic: "", form: "tab", strength: "" } })] }), null);
});

test("says nothing when the total is not certain", () => {
  for (const x of [{ duration: "cont" }, { duration: "" }, { duration: "till review" }, { dose: "" }, { dose: "10 units" }, { timing: "after_food,prn" }, { unit: "ml", form: "syrup" }, { unit: "puff" }, { duration: "0d" }]) assert.equal(n(x), null, JSON.stringify(x));
  // Methotrexate once a week must never become a daily count.
  for (const note of ["সপ্তাহে ১ দিন", "Once weekly", "একদিন পর পর", "alternate day", "every 3 days"]) assert.equal(n({ note }), null, note);
});

test("auto follows the dose, typed text stays, nothing prints by default", () => {
  assert.equal(supplyBn(line()), "");
  assert.equal(supplyBn(line({ supply: "auto" })), "মোট ১৪ টি");
  assert.equal(supplyBn(line({ supply: "auto", duration: "cont" })), "");
  assert.equal(supplyBn(line({ supply: "30" })), "মোট ৩০ টি");
  assert.equal(supplyText(line({ supply: " 1 bottle " })), "1 bottle");
});

test("routes: suited ones first, none lost, typed ones kept", () => {
  assert.deepEqual(routesFor("inj").first.map((r) => r.value).slice(0, 3), ["iv", "im", "sc"]);
  for (const form of ["tab", "inj", "drop", "powder"]) assert.equal(new Set([...routesFor(form).first, ...routesFor(form).rest]).size, ROUTES.length);
  assert.equal(routeBn("im"), "মাংসপেশিতে (IM)");
  assert.equal(routeBn("epidural"), "epidural");
  assert.equal(needsRoute(line({ form: "inj" })), true);
  assert.equal(needsRoute(line()), false);
});
