import assert from "node:assert/strict";
import { test } from "node:test";
import type { Given, Person } from "../../../patients/vaccines/schedule.ts";
import type { VaxItem } from "../../content.ts";
import { emptyContent, upgradeContent } from "../../content.ts";
import { formatVaccination, vaxText } from "./format.ts";
import { vaccinationDef } from "./meta.ts";
import { newVax, offered, setGiven, vaxName, vaxOfRow } from "./model.ts";

const today = "2027-01-01";
const given = (code: string, dose: number, givenOn: string): Given => ({ id: `${code}${dose}`, code, name: code, dose, givenOn, nextOn: null, brand: null, batchNo: null, place: null, note: null, doctor: { id: "d", fullName: "Dr. A" } });
const baby: Person = { sex: "female", ageYears: 0, birthDate: "2026-11-10", birthPrecision: "exact" };

test("off until the doctor ticks it in Layout", () => assert.equal(vaccinationDef.visibleByDefault, false));

test("due vaccines are offered first, then the nearest to come, not those added", () => {
  const names = (items: VaxItem[], g: Given[] = []) => offered(baby, g, items, today).map((r) => `${r.code}${r.dose} ${r.state}`);
  assert.deepEqual(names([], [given("bcg", 1, "2026-11-10")]), ["penta1 now", "opv1 now", "pcv1 now", "fipv1 now", "mr1 next"]);
  // Once dose 1 is given, dose 2 is the nearest to come.
  assert.deepEqual(names([], ["penta", "opv", "pcv", "fipv"].map((c) => given(c, 1, "2026-12-22")).concat(given("bcg", 1, "2026-11-10"))), ["penta2 next", "opv2 next", "pcv2 next"]);
  const added = vaxOfRow(offered(baby, [], [], today).find((r) => r.code === "penta")!);
  assert.ok(!names([added]).includes("penta1 now"));
  assert.deepEqual([added.status, added.date], ["advised", undefined]);
  // A woman with no tetanus dose recorded: offered, with no date made up.
  assert.deepEqual(offered({ sex: "female", ageYears: 30 }, [], [], today).map((r) => [r.code, r.dose, r.due]), [["td", 1, undefined]]);
});

test("a name of a course becomes its next dose; any other stays as typed", () => {
  const penta = newVax("pentavalent (dpt, hep b, hib)", [given("penta", 1, "2026-12-22")], []);
  assert.deepEqual([penta.code, penta.dose, vaxName(penta)], ["penta", 2, "Pentavalent (DPT, Hep B, Hib) 2"]);
  const flu = newVax(" Influenza ", [], []);
  assert.deepEqual([flu.label, flu.code, flu.status], ["Influenza", undefined, "advised"]);
  assert.equal(vaxName(newVax("BCG", [], [])), "BCG");
});

test("MR given before 9 months becomes the early dose, and back", () => {
  const p: Person = { ...baby, birthDate: "2026-06-01" };
  const mr = newVax("Measles-rubella (MR)", [], []);
  const early = { ...mr, ...setGiven(mr, today, p) };
  assert.deepEqual([early.code, early.dose, early.status], ["mr0", undefined, "given"]);
  const back = { ...early, ...setGiven(early, null, p) };
  assert.deepEqual([back.code, back.dose, back.status, back.date], ["mr", 1, "advised", undefined]);
  assert.equal(setGiven(mr, "2027-03-01", p).code, "mr");
});

test("the printed words", () => {
  const mr: VaxItem = { label: "Measles-rubella (MR)", code: "mr", dose: 1, status: "given", date: today, brand: "M-Vac", batchNo: "A12" };
  assert.equal(vaxText(mr), "Measles-rubella (MR) 1: given 01/01/2027, M-Vac, batch A12");
  assert.equal(vaxText({ label: "Influenza", status: "advised", date: "2027-02-10" }), "Influenza: due 10/02/2027");
  assert.equal(vaxText({ label: "Influenza", status: "advised" }), "Influenza");
  const old = emptyContent() as Partial<ReturnType<typeof emptyContent>>;
  delete old.vax;
  assert.deepEqual(formatVaccination(upgradeContent(old as ReturnType<typeof emptyContent>)), [{ lines: [] }]);
});
