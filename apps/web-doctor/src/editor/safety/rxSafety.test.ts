import assert from "node:assert/strict";
import { test } from "node:test";
import { parseContentV2 } from "../../../../api/src/prescriptions/content.ts";
import { applyGroup, contentForGroup, groupItems } from "../../groups/apply.ts";
import { emptyContent, type RxContentV2, type RxLine } from "../content.ts";
import { contentFromPast } from "../visit/pastVisit.ts";
import { encodeOverride, INTERACTION_SHEET, interactionOverrides } from "./interactionOverrides.ts";
import { blocking, rxAlerts, staleInteractionOverrides } from "./rxSafety.ts";

const patient = { id: "p1", name: "Karim", ageYears: 50, allergies: [], conditions: [] } as any;
const med = (generic: string, brand = generic): RxLine => ({ brand, generic, form: "tab", strength: "5 mg", dose: "1+0+0", unit: "", timing: "", duration: "7", doseSource: "manual", confirmed: true });
const rx = (...lines: RxLine[]): RxContentV2 => ({ ...emptyContent(), rx: lines });

function overridden(...lines: RxLine[]) {
  const c = rx(...lines);
  for (const a of blocking(rxAlerts(patient, c))) (c.specialty ??= {})[INTERACTION_SHEET] = { ...interactionOverrides(c), [a.pair!.key]: encodeOverride(a.pair!, "Monitored weekly") };
  return c;
}

for (const [a, b] of [["Warfarin", "Ibuprofen"], ["Warfarin", "Aspirin"], ["Losartan", "Spironolactone"], ["Sertraline", "Tramadol"], ["Methotrexate", "Naproxen"]]) {
  test(`${a} + ${b} blocks saving until a reason is given`, () => {
    const stop = blocking(rxAlerts(patient, rx(med(a), med(b))));
    assert.equal(stop.length, 1);
    assert.ok(stop[0].pair);
    assert.ok(stop[0].pair.key.length <= 60);
    const c = overridden(med(a), med(b));
    assert.equal(blocking(rxAlerts(patient, c)).length, 0);
    assert.equal(rxAlerts(patient, c)[0].overridden, "Monitored weekly");
  });
}

test("medicines typed by name work too, in any order", () => {
  const c = overridden(med("", "Warfarin"), med("", "Ibuprofen"));
  c.rx.reverse();
  assert.equal(blocking(rxAlerts(patient, c)).length, 0);
});

test("another drug under the same rule needs a new reason", () => {
  const c = overridden(med("Warfarin"), med("Ibuprofen"));
  c.rx.push(med("Naproxen"));
  assert.deepEqual(blocking(rxAlerts(patient, c)).map((a) => a.pair!.drugs), [["naproxen", "warfarin"]]);
  c.rx.splice(1, 1);
  assert.equal(staleInteractionOverrides(c).length, 1);
  assert.equal(blocking(rxAlerts(patient, c)).length, 1);
});

test("the server keeps the reason", () => {
  const c = overridden(med("Warfarin"), med("Ibuprofen"));
  const pair = rxAlerts(patient, c)[0].pair!;
  c.specialty![INTERACTION_SHEET][pair.key] = encodeOverride(pair, '"long" '.repeat(100));
  const stored = parseContentV2(JSON.parse(JSON.stringify(c))) as unknown as RxContentV2;
  assert.deepEqual(interactionOverrides(stored), interactionOverrides(c));
  assert.equal(blocking(rxAlerts(patient, stored)).length, 0);
});

test("repeating keeps the reason for the same patient only", () => {
  const past = { patientId: "p1", content: overridden(med("Warfarin"), med("Ibuprofen")), followUpDate: "", authoredOn: "2026-12-01" } as any;
  assert.equal(blocking(rxAlerts(patient, contentFromPast(past, "2026-12-20", "p1"))).length, 0);
  assert.equal(blocking(rxAlerts(patient, contentFromPast(past, "2026-12-20", "p2"))).length, 1);
});

test("templates neither keep nor bring a reason", () => {
  const c = overridden(med("Warfarin"), med("Ibuprofen"));
  assert.equal(contentForGroup(c, "all").specialty?.[INTERACTION_SHEET], undefined);
  assert.ok(!groupItems(c).some((i) => i.key === "specialty"));
  const applied = applyGroup(emptyContent(), { rx: c.rx, specialty: c.specialty }).content;
  assert.equal(blocking(rxAlerts(patient, applied)).length, 1);
  assert.equal(blocking(rxAlerts(patient, applyGroup(c, { rx: c.rx }, { replace: "all" }).content)).length, 1);
});
