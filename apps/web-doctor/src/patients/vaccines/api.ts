import { request } from "../../api/client";
import type { Given } from "./schedule";

export type Details = { givenOn: string | null; nextOn: string | null; brand: string; batchNo: string; place: string; note: string };
export type NewDose = Details & { id: string; code?: string; name: string; dose?: number };

const send = (method: string, body?: unknown): RequestInit => ({ method, ...(body ? { body: JSON.stringify(body) } : {}) });

export const listVaccines = (patientId: string) => request<Given[]>(`/patients/${patientId}/vaccines`);
/** All of one visit, saved together or not at all. */
export const recordVaccines = (patientId: string, items: NewDose[]) => request<Given[]>(`/patients/${patientId}/vaccines`, send("POST", { items }));
export const changeVaccine = (id: string, d: Partial<Details>) => request<Given[]>(`/vaccines/${id}`, send("PATCH", d));
export const deleteVaccine = (id: string) => request<Given[]>(`/vaccines/${id}`, send("DELETE"));
