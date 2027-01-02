import assert from "node:assert/strict";
import { test } from "node:test";
import { parseContentV2, toLegacy, type VaxItem } from "../prescriptions/content";
import { recordVaccines, vaccineChanges } from "./from-prescription";

const A = "9eaef7b1-5dc9-47a8-9681-ef8beb5d324a";
const B = "109ddd03-656a-4851-a7c6-e20924fb5674";
const today = "2027-01-01";
const mr: VaxItem = { id: A, label: "Measles-rubella (MR)", code: "mr", dose: 1, status: "given", date: "2026-12-30", batchNo: "A12" };
const flu: VaxItem = { id: B, label: "Influenza", status: "advised", date: "2027-02-10" };

test("only given vaccines are recorded, never on a day to come", () => {
  const { keep, gone } = vaccineChanges({ vax: [mr, flu] }, null, today);
  assert.deepEqual(keep, [{ id: A, code: "mr", name: "Measles-rubella (MR)", dose: 1, givenOn: "2026-12-30", brand: null, batchNo: "A12", note: null }]);
  assert.deepEqual(gone, []);
  assert.equal(vaccineChanges({ vax: [{ ...mr, date: "2027-03-01" }] }, null, today).keep[0].givenOn, today);
});

test("a dose taken off a changed prescription, or only advised now, is removed", () => {
  assert.deepEqual(vaccineChanges({ vax: [flu] }, { vax: [mr, flu] }, today).gone, [A]);
  assert.deepEqual(vaccineChanges({ vax: [{ ...mr, status: "advised" }] }, { vax: [mr] }, today).gone, [A]);
  assert.deepEqual(vaccineChanges({ vax: [mr] }, { vax: [mr] }, today).gone, []);
  // Written before this section existed.
  assert.deepEqual(vaccineChanges({}, {}, today), { keep: [], gone: [] });
});

test("content is checked, and older readers see the vaccines in the advice", () => {
  const raw = { schemaVersion: 2, oe: { vitals: {}, findings: [] }, vax: [mr, flu, { label: "X", id: "1", code: "<b>", status: "maybe", dose: 99 }, { id: A }] };
  const c = parseContentV2(raw);
  assert.deepEqual(c.vax, [mr, flu, { label: "X", status: "advised" }]);
  assert.equal(toLegacy(c, today).advice, "Vaccination: Measles-rubella (MR) 1: given 30/12/2026, batch A12\nVaccination: Influenza: due 10/02/2027\nVaccination: X");
});


test("a day that does not exist counts as the day of signing", () => {
  assert.equal(vaccineChanges({ vax: [{ ...mr, date: "2026-02-30" }] }, null, today).keep[0].givenOn, today);
});

test("correcting the day so that MR becomes the early dose corrects the same record", async () => {
  const row: Record<string, unknown> = { id: A, patientId: "p", doctorId: "d", code: "mr", dose: 1, name: mr.label };
  const matches = (w: Record<string, unknown>) => Object.entries(w).every(([k, v]) => row[k] === v);
  const tx = {
    prescription: { findFirst: async () => ({ content: { vax: [mr] } }) },
    patientVaccine: {
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: object }) => {
        if (!matches(where)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      count: async ({ where }: { where: Record<string, unknown> }) => (matches(where) ? 1 : 0),
      createMany: async () => ({ count: 0 }),
    },
  };
  const early: VaxItem = { id: A, label: "MR (early)", code: "mrearly", status: "given", date: "2026-10-01" };
  await recordVaccines(tx as never, { doctorId: "d", patientId: "p", content: { vax: [early] }, previousId: "rx", signedAt: new Date("2027-01-01T06:00:00Z") });
  assert.deepEqual([row.code, row.dose, row.name, (row.givenOn as Date).toISOString().slice(0, 10)], ["mrearly", null, "MR (early)", "2026-10-01"]);
});