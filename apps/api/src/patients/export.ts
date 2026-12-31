import type { Patient } from "@prisma/client";
import { clinicDay } from "../appointments/follow-up";
import { patientCode } from "./patient-number";

/** Columns of a patient export, in the order of the file. Keep in step with the doctor app's patients/exportFile.ts. */
export const EXPORT_COLUMNS = [
  "patientId", "name", "phone", "birthDate", "address",
  "age", "sex", "bloodGroup", "weightKg", "heightCm",
  "allergies", "conditions", "chronicMeds",
  "complaint", "diagnosis", "medicines",
  "lastVisit", "prescriptions", "created", "chamber", "referredBy",
] as const;
export type ExportColumn = (typeof EXPORT_COLUMNS)[number];

/** These tell who the patient is. The app leaves them out unless asked; the log says when they were in. */
export const IDENTIFYING: ExportColumn[] = ["patientId", "name", "phone", "birthDate", "address"];

export const EXPORT_MAX = 5000;

type Row = Omit<Patient, "nationalId"> & {
  chamber: { name: string } | null;
  prescriptions: Array<{ diagnosis: string | null; chiefComplaint: string | null; lines: Array<{ brand: string; strength: string | null }> }>;
  _count: { prescriptions: number };
};

/** A number, so a spreadsheet can sort and average it: whole years, or 0.6 below two years. */
export function ageYears(p: Pick<Patient, "birthDate" | "ageYears">, today: string): number | null {
  if (!p.birthDate) return p.ageYears;
  const now = new Date(`${today}T00:00:00Z`);
  const months = (now.getUTCFullYear() - p.birthDate.getUTCFullYear()) * 12 + now.getUTCMonth() - p.birthDate.getUTCMonth() - (now.getUTCDate() < p.birthDate.getUTCDate() ? 1 : 0);
  return months < 24 ? Math.round((Math.max(0, months) / 12) * 10) / 10 : Math.floor(months / 12);
}

/** One patient's cells. Complaint, diagnosis and medicines are from this doctor's last prescription. */
export function exportRow(columns: readonly ExportColumn[], p: Row, lastSeen: Date | null, today: string): Array<string | number | null> {
  const rx = p.prescriptions[0];
  const oneLine = (t?: string | null) => t?.split("\n").map((l) => l.trim()).filter(Boolean).join("; ") || null;
  const cell: Record<ExportColumn, () => string | number | null> = {
    patientId: () => patientCode(p.patientNo),
    name: () => p.name,
    phone: () => p.phone,
    // Only a known date of birth, not one worked out from a typed age.
    birthDate: () => (p.birthDate && p.birthPrecision === "exact" ? p.birthDate.toISOString().slice(0, 10) : null),
    address: () => oneLine(p.address),
    age: () => ageYears(p, today),
    sex: () => p.sex,
    bloodGroup: () => p.bloodGroup,
    weightKg: () => p.weightKg,
    heightCm: () => p.heightCm,
    allergies: () => p.allergies.join("; ") || null,
    conditions: () => p.conditions.join("; ") || null,
    chronicMeds: () => p.chronicMeds.join("; ") || null,
    complaint: () => oneLine(rx?.chiefComplaint),
    diagnosis: () => oneLine(rx?.diagnosis),
    medicines: () => rx?.lines.map((l) => [l.brand, l.strength].filter(Boolean).join(" ")).join("; ") || null,
    lastVisit: () => (lastSeen ? clinicDay(lastSeen) : null),
    prescriptions: () => p._count.prescriptions,
    created: () => clinicDay(p.createdAt),
    chamber: () => p.chamber?.name ?? null,
    referredBy: () => p.referredBy.join("; ") || null,
  };
  return columns.map((c) => cell[c]());
}
