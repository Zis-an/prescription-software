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
