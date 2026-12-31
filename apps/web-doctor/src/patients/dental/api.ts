import { request } from "../../api/client";

export type WorkStatus = "planned" | "started" | "done" | "cancelled";
export type Method = "cash" | "bkash" | "nagad" | "card" | "bank" | "other";
export type Work = { id: string; name: string; teeth: string[]; priceBdt: number; discountBdt: number; status: WorkStatus; note: string | null; doneOn: string | null; createdAt: string };
export type Payment = {
  id: string;
  receiptNo: string;
  kind: "payment" | "refund";
  amountBdt: number;
  method: Method;
  note: string | null;
  paidOn: string;
  /** Left to pay after this one. */
  balanceBdt: number;
  status: "ISSUED" | "VOID";
  voidReason: string | null;
  chamberId: string | null;
  chamber: { name: string; address: string | null; phone: string | null } | null;
  collectedBy: { fullName: string };
};
export type Summary = { estimateBdt: number; discountBdt: number; paidBdt: number; balanceBdt: number; dueNowBdt: number };
export type Dental = { work: Work[]; payments: Payment[]; summary: Summary };
export type Usual = { name: string; priceBdt: number; teeth: number };
export type WorkInput = { name: string; teeth: string[]; priceBdt: number; discountBdt: number; status: WorkStatus; note: string };
export type PaymentInput = { id: string; kind: Payment["kind"]; amountBdt: number; method: Method; paidOn: string; chamberId?: string; note: string };

const send = (method: string, body?: unknown): RequestInit => ({ method, ...(body ? { body: JSON.stringify(body) } : {}) });

export const getDental = (patientId: string) => request<Dental>(`/patients/${patientId}/treatments`);
export const usualWork = () => request<Usual[]>("/treatments/usual");
export const addWork = (patientId: string, id: string, w: WorkInput) => request<Dental>(`/patients/${patientId}/treatments`, send("POST", { id, ...w }));
export const changeWork = (id: string, w: Partial<WorkInput>) => request<Dental>(`/treatments/${id}`, send("PATCH", w));
export const deleteWork = (id: string) => request<Dental>(`/treatments/${id}`, send("DELETE"));
export const addPayment = (patientId: string, p: PaymentInput) => request<Dental>(`/patients/${patientId}/treatment-payments`, send("POST", p));
export const voidPayment = (id: string, reason: string) => request<Dental>(`/treatment-payments/${id}/void`, send("POST", { reason }));
