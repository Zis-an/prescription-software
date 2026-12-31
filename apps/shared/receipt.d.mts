import type { SlipLine } from "./pos-printer.mjs";

type Payment = {
  invoiceNo: string;
  status: string;
  voidReason?: string | null;
  feeBdt: number;
  tenderedBdt: number;
  changeBdt: number;
  paidAt: string;
  collectedBy?: { fullName: string } | null;
};
export type Visit = {
  chamber: { name: string; address?: string | null; phone?: string | null };
  doctor: { fullName: string; bmdcNumber?: string | null };
  patient: { name: string; phone?: string | null; ageYears?: number | null; birthDate?: string | null; birthPrecision?: string | null; sex?: string | null };
  serial?: number | null;
  /** YYYY-MM-DD */
  visitDate: string;
  /** As it prints, "5:30 pm". */
  time?: string | null;
  /** The fee before the discount. */
  feeBdt?: number | null;
  discountBdt?: number | null;
  receipt?: Payment | null;
};
export type StoredReceipt = Payment & Pick<Visit, "chamber" | "doctor" | "patient" | "serial" | "visitDate">;

export function receiptLines(v: Visit): SlipLine[];
export function storedReceiptLines(r: StoredReceipt, more?: Partial<Pick<Visit, "time" | "feeBdt" | "discountBdt">>): SlipLine[];
