import { ageText } from "./age.mjs";

/** The money receipt of a visit, as slip lines (pos-printer.mjs). */

const taka = (n) => `${Number(n || 0).toLocaleString("en-US")} Tk`;
const row = (left, right, more) => (right == null || right === "" ? [] : [{ left, right: String(right), ...more }]);
const day = (iso) => String(iso).slice(0, 10).split("-").reverse().join("/");

/**
 * `v` is the visit; `v.receipt` its payment. Without one, or with a void one,
 * the slip says so and is not a receipt.
 */
export function receiptLines(v) {
  const r = v.receipt;
  const paid = r?.status === "ISSUED";
  const p = v.patient;
  const fee = r ? r.feeBdt : Math.max(0, (v.feeBdt ?? 0) - (v.discountBdt ?? 0));
  // The discount shows only when it explains the amount taken.
  const discount = v.discountBdt && v.feeBdt - v.discountBdt === fee ? v.discountBdt : 0;
  return [
    { text: v.chamber.name, bold: true, size: 1.3 },
    ...(v.chamber.address ? [{ text: v.chamber.address, size: 0.9 }] : []),
    ...(v.chamber.phone ? [{ text: v.chamber.phone, size: 0.9 }] : []),
    { rule: true },
    { text: r ? "MONEY RECEIPT" : "VISIT FEE SLIP", bold: true, size: 1.1 },
    { text: paid ? "PAID" : r ? `VOID${r.voidReason ? `: ${r.voidReason}` : ""}` : v.feeBdt == null ? "NOT A RECEIPT" : "NOT PAID", bold: true, box: true },
    ...(v.serial != null ? [{ text: `Serial ${v.serial}`, bold: true, size: 1.5 }] : []),
    ...row("Receipt no", r?.invoiceNo),
    ...row("Visit", [day(v.visitDate), v.time].filter(Boolean).join(", ")),
    ...row("Patient", p.name, { bold: true }),
    ...row("Age / sex", [ageText(p), p.sex].filter(Boolean).join(" / ")),
    ...row("Phone", p.phone),
    ...row("Doctor", v.doctor.fullName),
    ...row("BMDC", v.doctor.bmdcNumber),
    { rule: true },
    ...(discount ? [...row("Visit fee", taka(v.feeBdt)), ...row("Discount", `-${taka(discount)}`)] : []),
    ...(r || v.feeBdt != null ? row(paid ? "Paid" : discount ? "To pay" : "Visit fee", taka(fee), { bold: true, size: 1.15 }) : []),
    ...(paid ? [...row("Cash received", taka(r.tenderedBdt)), ...row("Change", taka(r.changeBdt))] : []),
    { rule: true },
    ...row("Received by", paid ? r.collectedBy?.fullName : ""),
    ...row("Time", paid && r.paidAt ? new Date(r.paidAt).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : ""),
    { text: paid ? "Thank you. Please keep this receipt." : "This is not a receipt.", size: 0.9 },
  ];
}

/** A stored visit fee receipt (GET /visit-fees/receipts/:id) as slip lines. */
export const storedReceiptLines = (r, more = {}) =>
  receiptLines({ chamber: r.chamber, doctor: r.doctor, patient: r.patient, serial: r.serial, visitDate: r.visitDate, ...more, receipt: r });
