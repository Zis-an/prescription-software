import { request } from "../api/client";
import type { Baselines } from "./summary";

export const getBaselines = (patientId: string) => request<Baselines>(`/patients/${patientId}/baselines`);
/** Marks the results of `day` as baseline for these tests; null takes the marks off. */
export const markBaseline = (patientId: string, tests: string[], day: string | null) =>
  request<Baselines>(`/patients/${patientId}/baselines`, { method: "PUT", body: JSON.stringify({ tests, day }) });
