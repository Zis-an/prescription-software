import { request } from "../../api/client.ts";
import { lineFields } from "./log.ts";

export type Unit = "weeks" | "months";
/** A test to repeat while the medicine is taken, as often as the doctor set. */
export type Repeat = { name: string; every: number; unit: Unit };
export type Line = { id: string; day: string; stopped: boolean; dose: string | null; effect: string | null; sideEffects: string | null; note: string | null; testsDone: string[] };
/** `entries` come oldest first; the first one is the start. */
export type Medicine = { id: string; name: string; reason: string | null; tests: Repeat[]; doctor: { id: string; fullName: string }; entries: Line[] };

export type About = { name: string; reason: string; tests: Repeat[] };
export type LineFields = { day: string; stopped: boolean; dose: string; effect: string; sideEffects: string; note: string; testsDone: string[] };
export type NewLine = LineFields & { id: string };

const send = (method: string, body?: unknown): RequestInit => ({ method, ...(body ? { body: JSON.stringify(body) } : {}) });

// Each answers with the patient's whole list.
export const listLongTerm = (patientId: string) => request<Medicine[]>(`/patients/${patientId}/long-term`);
export const addMedicine = (patientId: string, m: About & { id: string; start: NewLine }) => request<Medicine[]>(`/patients/${patientId}/long-term`, send("POST", m));
export const changeMedicine = (id: string, m: About) => request<Medicine[]>(`/long-term/${id}`, send("PATCH", m));
export const deleteMedicine = (id: string) => request<Medicine[]>(`/long-term/${id}`, send("DELETE"));
export const recordLine = (id: string, line: NewLine) => request<Medicine[]>(`/long-term/${id}/entries`, send("POST", line));
export const changeLine = (id: string, line: LineFields) => request<Medicine[]>(`/long-term/entries/${id}`, send("PATCH", lineFields(line)));
export const deleteLine = (id: string) => request<Medicine[]>(`/long-term/entries/${id}`, send("DELETE"));
