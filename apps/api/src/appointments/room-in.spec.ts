import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { AppointmentsService } from "./appointments.module";
import { asDate, clinicDay } from "./follow-up";

test("a refused change to room in does not touch the queue", async () => {
  let touched = 0;
  const was = { id: "a", doctorId: "d", patientId: "p", chamberId: "c", date: asDate(clinicDay(new Date())), status: "confirmed", feeBdt: 500, discountBdt: null };
  const db = {
    appointment: { findUnique: async () => was, findFirst: async () => null },
    queueItem: { findFirst: async () => (touched++, { id: "q", status: "current" }) },
  };
  const service = new AppointmentsService(db as never, {} as never, {} as never);
  await assert.rejects(service.change({ id: "d", role: "DOCTOR" } as never, "a", { status: "room_in", discountBdt: 900 }), /discount/);
  assert.equal(touched, 0);
});

function roomIn(status = "room_in") {
  const today = clinicDay(new Date());
  const tomorrow = new Date(asDate(today).getTime() + 86_400_000).toISOString().slice(0, 10);
  const was: any = { id: "a", doctorId: "d", patientId: "p", chamberId: "c", date: asDate(today), fromDay: null, status, feeBdt: 500, discountBdt: null };
  const saved: any[] = [];
  let queued = 0;
  const db = {
    $transaction: async () => [],
    appointment: {
      findUnique: async () => was,
      findFirst: async () => null,
      update: async ({ data }: any) => {
        saved.push(data);
        return { ...was, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
      },
    },
    queueItem: { findFirst: async () => (queued++, { id: "q", status: "current" }), findMany: async () => [] },
  };
  const service = new AppointmentsService(db as never, {} as never, { appointmentChanged() {} } as never);
  const change = (dto: any) => service.change({ id: "d", role: "DOCTOR" } as never, "a", dto);
  return { today, tomorrow, saved, change, queued: () => queued };
}

const conflict = (e: any) => e.getStatus?.() === 409;

test("a room-in appointment cannot move to another day", async () => {
  const s = roomIn();
  await assert.rejects(s.change({ date: s.tomorrow }), (e: any) => conflict(e) && /in the room/.test(e.message));
  await assert.rejects(s.change({ date: s.tomorrow, status: "confirmed" }), conflict);
  assert.equal(s.saved.length, 0);
});

test("moving and bringing in at once is refused before the queue is touched", async () => {
  const s = roomIn("confirmed");
  await assert.rejects(s.change({ date: s.tomorrow, status: "room_in" }), conflict);
  assert.equal(s.queued(), 0);
  assert.equal(s.saved.length, 0);
});

test("a room-in appointment can still be edited on the same day", async () => {
  const s = roomIn();
  const a = await s.change({ date: s.today, feeBdt: 700, note: "late", chamberId: "c" });
  assert.deepEqual([a.status, a.feeBdt, a.note], ["room_in", 700, "late"]);
  assert.equal((await s.change({ status: "confirmed" })).status, "confirmed");
});

test("a confirmed appointment can still move", async () => {
  const s = roomIn("confirmed");
  assert.equal((await s.change({ date: s.tomorrow })).date, s.tomorrow);
});
