/** The patient export file. Pure, see exportFile.test.ts. The columns are those of apps/api/src/patients/export.ts. */

export const COLUMNS = {
  patientId: "Patient ID",
  name: "Name",
  phone: "Mobile",
  birthDate: "Date of birth",
  address: "Address",
  age: "Age (years)",
  sex: "Sex",
  bloodGroup: "Blood group",
  weightKg: "Weight (kg)",
  heightCm: "Height (cm)",
  allergies: "Allergies",
  conditions: "Conditions",
  chronicMeds: "Regular medicines",
  complaint: "Last complaint",
  diagnosis: "Last diagnosis",
  medicines: "Last medicines",
  lastVisit: "Last visit",
  prescriptions: "Prescriptions",
  created: "Created",
  chamber: "Chamber",
  referredBy: "Referred by",
} as const;
export type ExportColumn = keyof typeof COLUMNS;

export const GROUPS: Array<{ title: string; columns: ExportColumn[] }> = [
  { title: "About the patient", columns: ["age", "sex", "bloodGroup", "weightKg", "heightCm", "allergies", "conditions", "chronicMeds"] },
  { title: "Visits", columns: ["complaint", "diagnosis", "medicines", "lastVisit", "prescriptions", "created", "chamber", "referredBy"] },
  { title: "Who the patient is", columns: ["patientId", "name", "phone", "birthDate", "address"] },
];
export const IDENTIFYING = GROUPS[2].columns;
export const FIRST_CHOICE: ExportColumn[] = ["age", "sex", "complaint", "diagnosis", "medicines", "lastVisit", "prescriptions"];

/** 01711-000000: with the dash Excel keeps the first 0. */
const phone = (v: string) => v.replace(/^\+?88(?=01\d{9}$)/, "").replace(/^(01\d{3})(\d{6})$/, "$1-$2");

function cell(column: ExportColumn, v: string | number | null): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  const text = column === "phone" ? phone(v) : v;
  // Typed text that starts like a formula must not run when Excel opens the file.
  const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A CSV that Excel opens with Bangla intact (it needs the mark at the start). */
export function toCsv(columns: ExportColumn[], rows: Array<Array<string | number | null>>): string {
  const lines = [["No.", ...columns.map((c) => COLUMNS[c])].join(","), ...rows.map((r, i) => [i + 1, ...r.map((v, k) => cell(columns[k], v))].join(","))];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
