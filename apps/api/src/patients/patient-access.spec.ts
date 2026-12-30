import assert from "node:assert/strict";
import { test } from "node:test";
import { Role, User } from "@prisma/client";
import { offlineRxAccess, ownPatients, patientAccess, patientSearchWhere, patientWhereFor } from "./patient-access";

const doctor = { id: "d1", role: Role.DOCTOR, clinicId: "c1" } as User;

test("a doctor does not reach patients through the clinic", () => {
  assert.ok(!JSON.stringify(patientWhereFor(doctor)).includes("clinicId"));
});

test("a doctor's search lists the same patients as their Patients list", () => {
  assert.deepEqual(patientSearchWhere(doctor), { deletedAt: null, OR: ownPatients("d1") });
});

test("a serial in a shared chamber opens the patient on its own day only", () => {
  const rule = JSON.stringify(patientAccess(doctor, new Date("2026-12-30T17:00:00Z")));
  assert.match(rule, /"visitDate":\{"in":\["2026-12-30T12:00:00.000Z","2026-12-30T00:00:00.000Z"\]\}/);
  // 18:30 UTC is already the next day in Bangladesh.
  assert.match(JSON.stringify(patientAccess(doctor, new Date("2026-12-30T18:30:00Z"))), /2026-12-31T00:00:00/);
});

test("a prescription written offline is accepted for a chamber or clinic patient", () => {
  assert.ok(JSON.stringify(offlineRxAccess(doctor)).includes('"clinicId":"c1"'));
});
