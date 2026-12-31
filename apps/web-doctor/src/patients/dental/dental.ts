import type { SlipLine } from "../../../../shared/pos-printer.mjs";
import { receiptFoot, receiptTop, type ReceiptDesign, type ReceiptField } from "../../../../shared/receipt.mjs";
import { cleanTeeth, withTeeth } from "../../editor/sections/specialties/dentistry/teeth.ts";
import { fdi } from "../../editor/sections/specialties/dentistry/chart.ts";
import type { Dental, Method, Payment, Usual, Work, WorkStatus } from "./api.ts";

/** Dental work and dues: words, sums and slips. Pure, see dental.test.ts. */

export const STATUS: Record<WorkStatus, string> = { planned: "Planned", started: "Started", done: "Done", cancelled: "Cancelled" };
export const METHODS: Record<Method, string> = { cash: "Cash", bkash: "bKash", nagad: "Nagad", card: "Card", bank: "Bank", other: "Other" };

/** Offered before the doctor has a list of their own. */
export const COMMON_WORK = [
  "Scaling and polishing", "Filling", "Root canal treatment", "Crown", "Bridge", "Extraction", "Surgical extraction",
  "Post and core", "Partial denture", "Complete denture", "Implant", "Orthodontic treatment", "Teeth whitening", "Pulpotomy", "Fluoride application", "Fissure sealant",
];

export const taka = (n: number) => `${n.toLocaleString("en-US")} Tk`;

/** The teeth by their FDI numbers, as dentists write them: "16, 26". */
export const teethText = (teeth: readonly string[]) => cleanTeeth(teeth).map(fdi).join(", ");

/** A whole number of taka from a box; null when it is not one. Bangla digits are read too. */
export function readTaka(text: string): number | null {
  const t = text.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[,\s]/g, "");
  return /^\d{1,8}$/.test(t) ? Number(t) : null;
}

/** The names to offer: the doctor's own first, then the common ones they have not used. */
export function workNames(usual: readonly Usual[]): string[] {
  const own = new Set(usual.map((u) => u.name.toLowerCase()));
  return [...usual.map((u) => u.name), ...COMMON_WORK.filter((n) => !own.has(n.toLowerCase()))];
}

/** Last price of this work for one tooth (or as a whole, when it had none). */
export function usualPrice(usual: readonly Usual[], name: string): number | null {
  const u = usual.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  return u && u.priceBdt ? Math.round(u.priceBdt / Math.max(1, u.teeth)) : null;
}

type Planned = { label: string; teeth?: string[]; note?: string };

/** What the prescriptions plan that is not in the list yet. */
export function notListed(plans: readonly Planned[], work: readonly Work[]): Planned[] {
  const key = (name: string, teeth?: readonly string[]) => withTeeth(name.trim().toLowerCase(), teeth);
  const seen = new Set<string>();
  return plans.filter((p) => {
    const k = key(p.label, p.teeth);
    // One work may cover the teeth of several plans.
    const listed = work.some((w) => key(w.name) === key(p.label) && (p.teeth ?? []).every((t) => w.teeth.includes(t)));
    return !listed && !seen.has(k) && !!seen.add(k);
  });
}

export type Heading = { chamber: { name: string; address?: string | null; phone?: string | null }; patient: { name: string; phone?: string; code: string; facts: string }; doctor: { fullName: string; bmdc?: string }; design?: ReceiptDesign };

const day = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const row = (left: string, right?: string | null, more?: { bold?: boolean; size?: number }): SlipLine[] => (right ? [{ left, right, ...more }] : []);

function head(h: Heading, title: string, badge?: string): SlipLine[] {
  const shown = (k: ReceiptField, value?: string | null) => (h.design?.hide?.includes(k) ? "" : value);
  return [
    ...receiptTop(h.chamber, h.design),
    { text: title, bold: true, size: 1.1 },
    ...(badge ? [{ text: badge, bold: true, box: true }] : []),
    ...row("Patient", h.patient.name, { bold: true }),
    ...row("Patient ID", h.patient.code),
    ...row("Age / sex", shown("age", h.patient.facts)),
    ...row("Phone", shown("phone", h.patient.phone)),
    ...row("Doctor", shown("doctor", h.doctor.fullName)),
    ...row("BMDC", shown("bmdc", h.doctor.bmdc)),
  ];
}

/** Below 0 the patient has paid in advance. */
const left = (balance: number): SlipLine[] => row(balance < 0 ? "Paid in advance" : "Left to pay", taka(Math.abs(balance)), { bold: true });

/** The money receipt of one payment. The balance is the one of that moment, so a reprint says the same. */
export function paymentSlip(p: Payment, h: Heading): SlipLine[] {
  const refund = p.kind === "refund";
  const ok = p.status === "ISSUED";
  return [
    ...head({ ...h, chamber: p.chamber ?? h.chamber }, refund ? "REFUND RECEIPT" : h.design?.title || "MONEY RECEIPT", ok ? (refund ? "GIVEN BACK" : "PAID") : `VOID: ${p.voidReason ?? ""}`),
    { rule: true },
    ...row("Receipt no", p.receiptNo),
    ...row("Date", day(p.paidOn)),
    ...row("For", "Dental treatment"),
    ...row(refund ? "Given back" : "Paid", taka(p.amountBdt), { bold: true, size: 1.15 }),
    ...row("By", METHODS[p.method]),
    ...row("Note", p.note),
    ...(ok ? left(p.balanceBdt) : []),
    { rule: true },
    ...(h.design?.hide?.includes("collectedBy") ? [] : row(refund ? "Given by" : "Received by", p.collectedBy.fullName)),
    ...receiptFoot(ok, h.design),
  ];
}

/** The estimate the patient takes home: each work with its price, and what is left to pay. */
export function estimateSlip(d: Dental, h: Heading, today: string): SlipLine[] {
  const s = d.summary;
  return [
    ...head(h, "TREATMENT ESTIMATE", "NOT A RECEIPT"),
    ...row("Date", day(today)),
    { rule: true },
    ...d.work.filter((w) => w.status !== "cancelled").flatMap((w): SlipLine[] => [{ left: [w.name, teethText(w.teeth) && `(${teethText(w.teeth)})`].filter(Boolean).join(" "), right: taka(w.priceBdt) }]),
    { rule: true },
    ...row("Total", taka(s.estimateBdt)),
    ...(s.discountBdt ? row("Discount", `-${taka(s.discountBdt)}`) : []),
    ...(s.paidBdt ? row("Paid so far", taka(s.paidBdt)) : []),
    ...left(s.balanceBdt),
    { text: "An estimate: it may change with the treatment.", size: 0.9 },
  ];
}
