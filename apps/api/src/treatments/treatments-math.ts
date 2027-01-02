/** What a patient owes for dental work. Pure; amounts are whole taka. */

export const TREATMENT_STATUSES = ["planned", "started", "done", "cancelled"] as const;
export type TreatmentStatus = (typeof TREATMENT_STATUSES)[number];
export const PAYMENT_METHODS = ["cash", "bkash", "nagad", "card", "bank", "other"] as const;
export const PAYMENT_KINDS = ["payment", "refund"] as const;
export const MAX_TAKA = 10_000_000;

type Work = { status: string; priceBdt: number; discountBdt: number };
type Money = { kind: string; status: string; amountBdt: number };

export type TreatmentSummary = {
  /** All work that is not cancelled, before discount. */
  estimateBdt: number;
  discountBdt: number;
  /** Payments less refunds; voided ones are not counted. */
  paidBdt: number;
  /** Left to pay for all of it. Below 0: the patient has paid in advance. */
  balanceBdt: number;
  /** Left to pay for the work already done. */
  dueNowBdt: number;
};

export function summary(work: readonly Work[], money: readonly Money[]): TreatmentSummary {
  const live = work.filter((w) => w.status !== "cancelled");
  const add = (list: readonly Work[], of: (w: Work) => number) => list.reduce((n, w) => n + of(w), 0);
  const net = (w: Work) => w.priceBdt - w.discountBdt;
  const paidBdt = money.filter((m) => m.status === "ISSUED").reduce((n, m) => n + (m.kind === "refund" ? -m.amountBdt : m.amountBdt), 0);
  return {
    estimateBdt: add(live, (w) => w.priceBdt),
    discountBdt: add(live, (w) => w.discountBdt),
    paidBdt,
    balanceBdt: add(live, net) - paidBdt,
    dueNowBdt: Math.max(0, add(live.filter((w) => w.status === "done"), net) - paidBdt),
  };
}

const TOOTH = /^(?:UR|UL|LR|LL)[1-8A-E]$/;
export const cleanTeeth = (teeth: readonly string[]) => [...new Set(teeth.filter((t) => TOOTH.test(t)))];

/** "DT-20261231-1A2B-0007": the doctor's own running number, apart from visit fees (VF-). */
export const receiptNo = (seq: number, day: string, doctorId: string, tagLength = 4) =>
  `DT-${day.replace(/-/g, "")}-${doctorId.replace(/-/g, "").slice(0, tagLength).toUpperCase()}-${String(seq).padStart(4, "0")}`;
