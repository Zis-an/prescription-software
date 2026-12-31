import { ageText } from "./age.mjs";

/** The money receipt of a visit, as slip lines (pos-printer.mjs). */

const taka = (n) => `${Number(n || 0).toLocaleString("en-US")} Tk`;
const row = (left, right, more) => (right == null || right === "" ? [] : [{ left, right: String(right), ...more }]);
const day = (iso) => String(iso).slice(0, 10).split("-").reverse().join("/");

const lines = (text, more) => String(text || "").split("\n").filter(Boolean).map((t) => ({ text: t, ...more }));
/** Part of the paper's width the logo takes. */
const LOGO = { s: 0.35, m: 0.55, l: 0.85 };

/** The top of a receipt: logo, chamber, the doctor's own lines. The chamber's name stays when there is no logo in its place. */
export function receiptTop(chamber, design = {}) {
  const hidden = (k) => !!design.hide?.includes(k);
  return [
    ...(design.logo ? [{ image: design.logo, width: LOGO[design.logoSize] ?? LOGO.m }] : []),
    ...(design.logo && hidden("chamberName") ? [] : [{ text: chamber.name, bold: true, size: 1.3 }]),
    ...(chamber.address && !hidden("address") ? [{ text: chamber.address, size: 0.9 }] : []),
    ...(chamber.phone && !hidden("chamberPhone") ? [{ text: chamber.phone, size: 0.9 }] : []),
    ...lines(design.header, { size: 0.9 }),
    { rule: true },
  ];
}

/** The last words of a receipt. A paper that is no receipt always says so. */
export const receiptFoot = (valid, design = {}) =>
  valid ? lines(design.footer || "Thank you. Please keep this receipt.", { size: 0.9 }) : [{ text: "This is not a receipt.", size: 0.9 }];

/**
 * The design of this doctor's receipts in this chamber. `get(path)` asks the API.
 * Without an answer the one used last is taken: a payment must print in any case.
 */
export async function loadDesign(get, chamberId, doctorId) {
  const key = `cos.receiptDesign.${chamberId}.${doctorId}`;
  try {
    const design = (await get(`/receipt-design?chamberId=${encodeURIComponent(chamberId)}&doctorId=${encodeURIComponent(doctorId)}`)) || {};
    try {
      localStorage.setItem(key, JSON.stringify(design));
    } catch {
      /* no room or private mode */
    }
    return design;
  } catch {
    try {
      return JSON.parse(localStorage.getItem(key) || "{}") || {};
    } catch {
      return {};
    }
  }
}

/**
 * `v` is the visit; `v.receipt` its payment. Without one, or with a void one,
 * the slip says so and is not a receipt. `design` (loadDesign) changes the look;
 * status, number, date, patient and amount always print.
 */
export function receiptLines(v, design = {}) {
  const unless = (k, rows) => (design.hide?.includes(k) ? [] : rows);
  const r = v.receipt;
  const paid = r?.status === "ISSUED";
  const p = v.patient;
  const fee = r ? r.feeBdt : Math.max(0, (v.feeBdt ?? 0) - (v.discountBdt ?? 0));
  // The discount shows only when it explains the amount taken.
  const discount = v.discountBdt && v.feeBdt - v.discountBdt === fee ? v.discountBdt : 0;
  return [
    ...receiptTop(v.chamber, design),
    { text: r ? design.title || "MONEY RECEIPT" : "VISIT FEE SLIP", bold: true, size: 1.1 },
    { text: paid ? "PAID" : r ? `VOID${r.voidReason ? `: ${r.voidReason}` : ""}` : v.feeBdt == null ? "NOT A RECEIPT" : "NOT PAID", bold: true, box: true },
    ...unless("serial", v.serial != null ? [{ text: `Serial ${v.serial}`, bold: true, size: 1.5 }] : []),
    ...row("Receipt no", r?.invoiceNo),
    ...row("Visit", [day(v.visitDate), v.time].filter(Boolean).join(", ")),
    ...row("Patient", p.name, { bold: true }),
    ...unless("age", row("Age / sex", [ageText(p), p.sex].filter(Boolean).join(" / "))),
    ...unless("phone", row("Phone", p.phone)),
    ...unless("doctor", row("Doctor", v.doctor.fullName)),
    ...unless("bmdc", row("BMDC", v.doctor.bmdcNumber)),
    { rule: true },
    ...(discount ? [...row("Visit fee", taka(v.feeBdt)), ...row("Discount", `-${taka(discount)}`)] : []),
    ...(r || v.feeBdt != null ? row(paid ? "Paid" : discount ? "To pay" : "Visit fee", taka(fee), { bold: true, size: 1.15 }) : []),
    ...unless("cash", paid ? [...row("Cash received", taka(r.tenderedBdt)), ...row("Change", taka(r.changeBdt))] : []),
    { rule: true },
    ...unless("collectedBy", row("Received by", paid ? r.collectedBy?.fullName : "")),
    ...unless("time", row("Time", paid && r.paidAt ? new Date(r.paidAt).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "")),
    ...receiptFoot(paid, design),
  ];
}

/** A stored visit fee receipt (GET /visit-fees/receipts/:id) as slip lines. */
export const storedReceiptLines = (r, more = {}, design = {}) =>
  receiptLines({ chamber: r.chamber, doctor: r.doctor, patient: r.patient, serial: r.serial, visitDate: r.visitDate, ...more, receipt: r }, design);
