import assert from "node:assert/strict";
import { test } from "node:test";
import type { Dental, Payment, Work } from "./api.ts";
import { estimateSlip, notListed, paymentSlip, readTaka, teethText, usualPrice, workNames, type Heading } from "./dental.ts";

const work = (o: Partial<Work>): Work => ({ id: "1", name: "Filling", teeth: [], priceBdt: 1000, discountBdt: 0, status: "planned", note: null, doneOn: null, createdAt: "", ...o });
const h: Heading = { chamber: { name: "Green Life" }, patient: { name: "Rahima", code: "P000001", facts: "40 y / F" }, doctor: { fullName: "Dr. A" } };
const text = (lines: ReturnType<typeof paymentSlip>) => lines.map((l) => l.text ?? (l.rule ? "--" : `${l.left}: ${l.right}`));

test("an amount is whole taka, in English or Bangla digits", () => {
  assert.deepEqual(["5,000", "৫০০০", " 0 ", "", "12.5", "-5", "abc"].map(readTaka), [5000, 5000, 0, null, null, null, null]);
});

test("the doctor's own work and last price come first", () => {
  const usual = [{ name: "filling", priceBdt: 3000, teeth: 2 }, { name: "My scaling", priceBdt: 1500, teeth: 0 }];
  assert.deepEqual(workNames(usual).slice(0, 2), ["filling", "My scaling"]);
  assert.ok(!workNames(usual).includes("Filling"));
  assert.equal(usualPrice(usual, "Filling "), 1500);
  assert.equal(usualPrice(usual, "Crown"), null);
});

test("work planned on a prescription is offered once, and not when it is listed", () => {
  const plans = [{ label: "Filling", teeth: ["UR6"] }, { label: "Filling", teeth: ["UL6"] }, { label: "filling", teeth: ["UL6"] }];
  assert.deepEqual(notListed(plans, [work({ teeth: ["UR6"] })]), [plans[1]]);
  assert.deepEqual(notListed(plans, [work({ teeth: ["UR6", "UL6", "UL7"] })]), []);
});

test("a receipt keeps the balance of its day; a void one says so and gives none", () => {
  const p: Payment = { id: "1", receiptNo: "DT-1", kind: "payment", amountBdt: 2000, method: "bkash", note: null, paidOn: "2026-12-31", balanceBdt: 3000, status: "ISSUED", voidReason: null, chamber: null, collectedBy: { fullName: "Dr. A" } };
  const ok = text(paymentSlip(p, h));
  for (const l of ["MONEY RECEIPT", "PAID", "Paid: 2,000 Tk", "By: bKash", "Left to pay: 3,000 Tk", "Date: 31/12/2026"]) assert.ok(ok.includes(l), l);
  assert.ok(text(paymentSlip({ ...p, balanceBdt: -500 }, h)).includes("Paid in advance: 500 Tk"));
  const bad = text(paymentSlip({ ...p, status: "VOID", voidReason: "typed twice" }, h));
  assert.ok(bad.includes("VOID: typed twice") && bad.includes("This is not a receipt.") && !bad.some((l) => l.startsWith("Left to pay")));
});

test("an estimate leaves out cancelled work and is not a receipt", () => {
  const d: Dental = { work: [work({ teeth: ["UR6"] }), work({ name: "Crown", status: "cancelled" })], payments: [], summary: { estimateBdt: 1000, discountBdt: 100, paidBdt: 0, balanceBdt: 900, dueNowBdt: 0 } };
  const t = text(estimateSlip(d, h, "2026-12-31"));
  assert.ok(t.includes("NOT A RECEIPT") && t.includes("Filling (16): 1,000 Tk") && t.includes("Left to pay: 900 Tk") && !t.some((l) => l.startsWith("Crown")));
  assert.equal(teethText(["UL6", "UR6"]), "16, 26");
});
