import { printSlip } from "../../../shared/pos-printer.mjs";
import { loadDesign, storedReceiptLines } from "../../../shared/receipt.mjs";
import { request } from "../api/client";
import type { VisitFeeReceipt } from "./api";

/** Prints a visit fee receipt on the printer this device is set up with. */
export const printVisitFeeReceipt = async (row: VisitFeeReceipt): Promise<void> => printSlip(storedReceiptLines(row, {}, await receiptDesign(row.chamberId, row.doctorId)), row.invoiceNo);

/** For printing: never fails, and falls back to the design used last. */
export const receiptDesign = (chamberId: string, doctorId: string) => loadDesign((path) => request(path), chamberId, doctorId);
