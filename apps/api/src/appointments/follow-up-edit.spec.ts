import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { PrescriptionsModule } from "../prescriptions/prescriptions.module";
import { SyncModule } from "../sync/sync.module";
import { AppointmentsService } from "./appointments.module";
import { asDate, clinicDay } from "./follow-up";

type Any = any;
const today = clinicDay(new Date());
const on = (n: number) => new Date(asDate(today).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const at = (n: number) => new Date(`${on(n)}T12:00:00+06:00`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

const val = (v: Any) => (v instanceof Date ? v.getTime() : v);
function matches(row: Any, where: Any): boolean {
  return Object.entries<Any>(where).every(([k, w]) => {
    if (w === undefined) return true;
    if (k === "OR") return w.some((x: Any) => matches(row, x));
    if (k === "NOT") return !matches(row, w);
    const v = val(row[k] ?? null);
    if (w === null || w instanceof Date || typeof w !== "object") return v === val(w);
    if ("in" in w) return w.in.includes(v);
    if ("not" in w) return v !== val(w.not);
    if (v === null) return false;
    return (!("lt" in w) || v < val(w.lt)) && (!("lte" in w) || v <= val(w.lte));
  });
}

function setup() {
  const appts: Any[] = [];
  const rxs: Any[] = [];
  const who = { doctorId: "d", patientId: "p" };
  const db: Any = {
    $transaction: async () => [],
    prescription: { findFirst: async ({ where }: Any) => rxs.find((r) => matches(r, where)) ?? null },
    appointment: {
      findUnique: async ({ where }: Any) => {
        const r = appts.find((a) => matches(a, where.doctorId_patientId_fromDay));
        return r ? { ...r } : null;
      },
      findFirst: async ({ where }: Any) => {
        const r = appts.find((a) => matches(a, where));
        return r ? { ...r } : null;
      },
      create: async ({ data }: Any) => void appts.push({ id: `a${appts.length}`, ...data }),
      updateMany: async ({ where, data }: Any) => {
        const hit = appts.filter((a) => matches(a, where));
        hit.forEach((a) => Object.assign(a, data));
        return { count: hit.length };
      },
    },
  };
  const service = new AppointmentsService(db, {} as never, { appointmentChanged() {}, queueChanged() {} } as never);
  const addRx = (id: string, day: number, fu: Any) => {
    const content = { fu };
    rxs.push({ id, ...who, content, followUpDate: fu?.date ?? null, signedAt: at(day), createdAt: at(day) });
    return content;
  };
  /** An earlier prescription signed `day` days from today, with its follow-up. */
  const earlier = (day: number, fu: Any, status: string, booked = fu?.date) => {
    addRx("old", day, fu);
    if (booked) appts.push({ id: "a0", ...who, chamberId: "c", fromDay: asDate(on(day)), date: asDate(booked), status, prescriptionId: "old" });
  };
  const sign = (fu: Any, previousId: string | null = "old", id = "new") => {
    addRx(id, 0, fu);
    const date = fu?.date ?? (fu?.days ? on(fu.days) : "");
    return service.fromPrescription({ ...who, chamberId: "c2", prescriptionId: id, signedAt: at(0), dates: [date], previousId });
  };
  return { appts, earlier, sign };
}

const SETTLED = ["room_in", "arrived", "completed", "followup", "done", "no_show", "cancelled"];

test("saving the same follow-up again keeps a settled status", async () => {
  for (const status of SETTLED) {
    for (const [day, fu, prev] of [[0, on(0), "old"], [0, on(5), null], [-10, on(0), "old"], [-10, on(5), "old"]] as const) {
      const s = setup();
      s.earlier(day, { date: fu }, status);
      assert.deepEqual(await s.sign({ date: fu }, prev), { status: "none" });
      assert.equal(s.appts.length, 1);
      assert.deepEqual([s.appts[0].status, iso(s.appts[0].date), s.appts[0].chamberId, s.appts[0].prescriptionId], [status, fu, "c", "new"]);
    }
  }
});

test("a missed follow-up and a removed settled one stay as they are", async () => {
  const missed = setup();
  missed.earlier(-10, { date: on(-3) }, "confirmed");
  await missed.sign({ date: on(-3) });
  assert.equal(missed.appts.length, 1);
  assert.equal(iso(missed.appts[0].date), on(-3));
  for (const status of [...SETTLED, "confirmed"]) {
    const s = setup();
    s.earlier(-10, { date: on(-3) }, status);
    assert.deepEqual(await s.sign(null), { status: "none" });
    assert.equal(s.appts[0].status, status);
  }
});

test("a day count is the same follow-up on a later day", async () => {
  const s = setup();
  s.earlier(-10, { days: 7 }, "completed", on(-3));
  await s.sign({ days: 7 });
  await s.sign({ days: 7 }, "new", "third");
  assert.deepEqual(s.appts.map((a) => [a.status, iso(a.date)]), [["completed", on(-3)]]);
});

test("a pending follow-up survives an edit on a later day and keeps a manual move", async () => {
  const s = setup();
  s.earlier(-5, { date: on(5) }, "confirmed", on(6));
  assert.deepEqual(await s.sign({ date: on(5) }), { status: "booked", date: on(6) });
  assert.deepEqual(s.appts.map((a) => [a.status, iso(a.date)]), [["confirmed", on(6)]]);
  assert.deepEqual(await s.sign({ date: on(9) }, "new", "third"), { status: "booked", date: on(9) });
  assert.deepEqual(s.appts.map((a) => [a.status, iso(a.date)]), [["confirmed", on(9)]]);
  assert.deepEqual(await s.sign(null, "third", "fourth"), { status: "cancelled" });
});

test("another, later day books a settled follow-up again", async () => {
  const same = setup();
  same.earlier(0, { date: on(3) }, "cancelled");
  assert.deepEqual(await same.sign({ date: on(8) }), { status: "booked", date: on(8) });
  assert.deepEqual(same.appts.map((a) => [a.status, iso(a.date)]), [["confirmed", on(8)]]);

  const old = setup();
  old.earlier(-10, { date: on(-3) }, "completed");
  assert.deepEqual(await old.sign({ date: on(8) }), { status: "booked", date: on(8) });
  assert.deepEqual(old.appts.map((a) => [a.status, iso(a.date)]), [["completed", on(-3)], ["confirmed", on(8)]]);
  await old.sign({ date: on(8) }, "new", "third");
  assert.equal(old.appts.length, 2);
});

test("a patient in the room is not moved by an edit", async () => {
  const s = setup();
  s.earlier(-10, { date: on(0) }, "room_in");
  await s.sign({ date: on(8) });
  assert.deepEqual(s.appts.map((a) => [a.status, iso(a.date)]), [["room_in", on(0)]]);
});

test("a follow-up taken off and put back is booked again", async () => {
  const s = setup();
  s.earlier(0, { date: on(0) }, "confirmed");
  await s.sign(null);
  assert.deepEqual(await s.sign({ date: on(0) }, "new", "third"), { status: "booked", date: on(0) });
});

test("an edit never books a day that has passed", async () => {
  const none = setup();
  none.earlier(-10, null, "");
  assert.deepEqual(await none.sign({ date: on(-2) }), { status: "none" });
  assert.equal(none.appts.length, 0);

  const settled = setup();
  settled.earlier(-10, { date: on(-5) }, "completed");
  await settled.sign({ date: on(-2) });
  assert.deepEqual(settled.appts.map((a) => [a.status, iso(a.date)]), [["completed", on(-5)]]);
});

test("a first prescription books and closes earlier follow-ups as before", async () => {
  const s = setup();
  s.earlier(-10, { date: on(2) }, "confirmed");
  assert.deepEqual(await s.sign({ date: on(7) }, null), { status: "booked", date: on(7) });
  assert.deepEqual(s.appts.map((a) => a.status), ["completed", "confirmed"]);
});

test("online and offline signing pass on which prescription is edited", async () => {
  const got: Any[] = [];
  const appointments = { fromPrescription: async (rx: Any) => (got.push(rx.previousId), { status: "none" }) };
  const db: Any = {
    $transaction: async (fn: Any) => fn(db),
    orgSetting: { findUnique: async () => null },
    auditLog: { create: async () => ({}) },
    patient: { findFirst: async () => ({ id: "p", deletedAt: null }) },
    prescription: { findUnique: async () => null, findFirst: async () => null, updateMany: async () => ({}), create: async () => ({ id: "rx", chamberId: null, signedAt: new Date() }) },
  };
  const doctor = { id: "d", role: "DOCTOR" };
  const body = { patientId: "p", previousId: "old", lines: [{ brand: "Napa" }] };
  const Online = Reflect.getMetadata("controllers", PrescriptionsModule)[0];
  await new Online(db, null, appointments, null, null).sign({ user: { id: "d", role: "SUPER_ADMIN" } }, body); // skips the plan lookup
  const Sync = Reflect.getMetadata("controllers", SyncModule)[0];
  await new Sync(db, null, null, appointments, null, null).applyOp({ id: "op", type: "prescription.sign", payload: body }, "d", doctor, {
    prescriptionSignEnabled: true,
    appointmentsEnabled: true,
  });
  assert.deepEqual(got, ["old", "old"]);
});
