import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { asDate, clinicDay } from "../appointments/follow-up";
import { callNextIfAutomatic } from "../queue/queue-flow";
import { SyncModule } from "./sync.module";

type Any = any;
const doctor = { id: "d", role: "DOCTOR" };
const controls = { queueEnabled: true, prescriptionSignEnabled: true, appointmentsEnabled: true };

function setup(over: { row?: Any; patient?: Any } = {}) {
  const log = { left: 0, created: [] as Any[], followUps: 0 };
  const db: Any = {
    $queryRaw: async () => [],
    $transaction: async (fn: Any) => fn(db),
    userChamber: { findUnique: async () => ({}) },
    patient: { findFirst: async () => over.patient ?? { id: "p", deletedAt: null } },
    appointment: { updateMany: async () => void log.left++ },
    orgSetting: { findUnique: async () => null },
    prescription: { findUnique: async () => null, create: async () => ({ id: "rx", chamberId: null, signedAt: new Date() }) },
    queueItem: {
      findUnique: async () => over.row ?? null,
      findUniqueOrThrow: async () => over.row,
      findMany: async () => [{ patientId: "other" }],
      findFirst: async () => null,
      update: async () => ({}),
      updateMany: async () => ({}),
      create: async ({ data }: Any) => void log.created.push(data),
    },
  };
  const Controller = Reflect.getMetadata("controllers", SyncModule)[0];
  const sync = new Controller(db, null, null, { fromPrescription: async () => void log.followUps++ }, null, null);
  const push = (type: string, payload: Any) => sync.applyOp({ id: "op", type, payload }, "d", doctor, controls);
  return { log, push };
}

test("clearing the room of an earlier day leaves today's appointments alone", async () => {
  const today = asDate(clinicDay(new Date()));
  for (const [visitDate, expected] of [[today, 2], [new Date(today.getTime() - 86_400_000), 0]] as const) {
    const s = setup({ row: { id: "q", chamberId: "c", patientId: "p", status: "waiting", visitDate, updatedAt: new Date(0) } });
    await s.push("queue.upsert", { id: "q", chamberId: "c", patientId: "p", status: "current", updatedAt: new Date().toISOString() });
    assert.equal(s.log.left, expected);
  }
});

test("a new row without a day goes on the day it was written", async () => {
  const s = setup();
  await s.push("queue.upsert", { id: "q", chamberId: "c", patientId: "p", serial: 3, status: "done", updatedAt: "2026-12-20T19:00:00Z" });
  assert.equal(s.log.created[0].visitDate.toISOString().slice(0, 10), "2026-12-21");
});

test("an offline prescription for a deleted patient is kept without booking a follow-up", async () => {
  for (const [deletedAt, expected] of [[null, 1], [new Date(), 0]] as const) {
    const s = setup({ patient: { id: "p", deletedAt } });
    await s.push("prescription.sign", { id: "rx", patientId: "p", lines: [{ brand: "Napa" }] });
    assert.equal(s.log.followUps, expected);
  }
});

test("the automatic call skips deleted patients", async () => {
  const asked: Any[] = [];
  const tx = {
    queueSetup: { findUnique: async () => ({ config: { autoCall: true } }) },
    queuePause: { findUnique: async () => null },
    queueItem: { findFirst: async ({ where }: Any) => (asked.push(where), null) },
  };
  await callNextIfAutomatic(tx as never, { chamberId: "c", visitDate: new Date() });
  assert.deepEqual(asked.find((w) => w.status === "waiting")?.patient, { deletedAt: null });
});
