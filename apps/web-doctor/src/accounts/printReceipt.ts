import { printSlip } from "../../../shared/pos-printer.mjs";
import { storedReceiptLines } from "../../../shared/receipt.mjs";
import type { VisitFeeReceipt } from "./api";

/** Prints a visit fee receipt on the printer this device is set up with. */
export const printVisitFeeReceipt = (row: VisitFeeReceipt): Promise<void> => printSlip(storedReceiptLines(row), row.invoiceNo);
