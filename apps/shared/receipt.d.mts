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

/** What a doctor may leave out; the rest always prints. Same list as apps/api/src/receipt-design/design.ts. */
export type ReceiptField = "chamberName" | "address" | "chamberPhone" | "serial" | "age" | "phone" | "doctor" | "bmdc" | "cash" | "collectedBy" | "time";
export type ReceiptDesign = { /** PNG or JPEG data URL. */ logo?: string; logoSize?: "s" | "m" | "l"; title?: string; header?: string; footer?: string; hide?: ReceiptField[] };

export function receiptTop(chamber: Visit["chamber"], design?: ReceiptDesign): SlipLine[];
export function receiptFoot(valid: boolean, design?: ReceiptDesign): SlipLine[];
export function loadDesign(get: (path: string) => Promise<unknown>, chamberId: string, doctorId: string): Promise<ReceiptDesign>;
export function receiptLines(v: Visit, design?: ReceiptDesign): SlipLine[];
export function storedReceiptLines(r: StoredReceipt, more?: Partial<Pick<Visit, "time" | "feeBdt" | "discountBdt">>, design?: ReceiptDesign): SlipLine[];
