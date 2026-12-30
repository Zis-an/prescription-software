import { strict as assert } from "node:assert";
import { test } from "node:test";
import { serialStep } from "./booked-serial-rules";

const today = "2026-12-30";
const appt = (over = {}) => ({ status: "confirmed", date: today, chamberId: "c1", ...over });
const row = (over = {}) => ({ status: "waiting", date: today, chamberId: "c1", ...over });

test("a booking gets a serial once, on its own day", () => {
  assert.equal(serialStep(appt(), null, { today }), "give");
  assert.equal(serialStep(appt({ date: "2027-01-05" }), null, { today }), "give");
  assert.equal(serialStep(appt(), row(), { today }), "keep");
  assert.equal(serialStep(appt({ chamberId: null }), null, { today }), "keep");
  assert.equal(serialStep(appt({ date: "2026-12-29" }), null, { today }), "keep");
});

test("rebooking for another day or chamber moves the serial, but not the patient in the room", () => {
  assert.equal(serialStep(appt({ date: "2027-01-05" }), row(), { today }), "move");
  assert.equal(serialStep(appt({ chamberId: "c2" }), row(), { today }), "move");
  assert.equal(serialStep(appt({ date: "2027-01-05" }), row({ status: "current" }), { today }), "keep");
});

test("a cancelled booking gives its serial up, a missed one stays as not here", () => {
  assert.equal(serialStep(appt({ status: "cancelled" }), row(), { today }), "drop");
  assert.equal(serialStep(appt({ status: "no_show" }), row(), { today }), "skip");
  assert.equal(serialStep(appt({ status: "cancelled" }), row({ status: "done" }), { today }), "keep");
  assert.equal(serialStep(appt({ status: "cancelled" }), null, { today }), "keep");
});

test("a visit seen without a call leaves the list; one seen early drops its later serial", () => {
  assert.equal(serialStep(appt({ status: "completed" }), row(), { today }), "done");
  assert.equal(serialStep(appt({ status: "followup" }), row(), { today }), "done");
  assert.equal(serialStep(appt({ status: "completed", date: "2027-01-05" }), row({ date: "2027-01-05" }), { today }), "drop");
});

test("only confirming the booking again brings back a patient marked not here", () => {
  assert.equal(serialStep(appt(), row({ status: "skipped" }), { today }), "keep");
  assert.equal(serialStep(appt(), row({ status: "skipped" }), { today, reopened: true }), "reopen");
});
