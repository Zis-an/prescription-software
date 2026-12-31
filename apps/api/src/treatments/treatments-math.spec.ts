import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanTeeth, receiptNo, summary } from "./treatments-math";

const w = (status: string, priceBdt: number, discountBdt = 0) => ({ status, priceBdt, discountBdt });
const m = (amountBdt: number, kind = "payment", status = "ISSUED") => ({ amountBdt, kind, status });

test("the balance is the work less discount and payments; cancelled work and voided money do not count", () => {
  assert.deepEqual(summary([w("done", 5000, 500), w("planned", 8000), w("cancelled", 9000, 100)], [m(3000), m(1000), m(700, "payment", "VOID")]), {
    estimateBdt: 13000,
    discountBdt: 500,
    paidBdt: 4000,
    balanceBdt: 8500,
    dueNowBdt: 500,
  });
});

test("money paid in advance shows as a balance below 0, and a refund brings it back", () => {
  assert.equal(summary([], [m(2000)]).balanceBdt, -2000);
  assert.equal(summary([], [m(2000), m(2000, "refund")]).balanceBdt, 0);
  assert.equal(summary([w("planned", 5000)], []).dueNowBdt, 0);
});

test("teeth are valid and once each; receipts have their own number", () => {
  assert.deepEqual(cleanTeeth(["UR6", "UR6", "LLC", "XX1", "UR9"]), ["UR6", "LLC"]);
  assert.equal(receiptNo(7, "2026-12-31", "1a2b3c4d-0"), "DT-20261231-1A2B-0007");
});
