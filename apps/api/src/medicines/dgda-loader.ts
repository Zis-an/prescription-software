import * as fs from "node:fs";
import * as path from "node:path";

export type DgdaMedicineRow = {
  externalId: string;
  brand: string;
  generic: string;
  strength: string | null;
  form: string | null;
  company: string | null;
  dar: string | null;
  system: string | null;
  useFor: string | null;
  priceBdt: number | null;
};

type DgdaRow = (string | number | null)[];

/** Resolve DGDA pack paths (monorepo / optional container layouts). */
export function dgdaPackCandidates(): string[] {
  return [
    process.env.DGDA_DRUGS_PATH?.trim(),
    path.resolve(process.cwd(), "../../app-templates/frontend/clinical-os-doctor/data/dgda-drugs.js"),
    path.resolve(process.cwd(), "app-templates/frontend/clinical-os-doctor/data/dgda-drugs.js"),
    path.resolve(__dirname, "../../../../app-templates/frontend/clinical-os-doctor/data/dgda-drugs.js"),
    path.resolve(__dirname, "../../../app-templates/frontend/clinical-os-doctor/data/dgda-drugs.js"),
  ].filter(Boolean) as string[];
}

export function resolveDgdaPackPath(): string | null {
  return dgdaPackCandidates().find((p) => fs.existsSync(p)) || null;
}

/** Load rows from `dgda-drugs.js` (`window.ClinicalOSDrugKB = {...}`). */
export function loadDgdaRows(limit?: number): {
  file: string | null;
  totalInFile: number;
  rows: DgdaMedicineRow[];
} {
  const file = resolveDgdaPackPath();
  if (!file) return { file: null, totalInFile: 0, rows: [] };

  const raw = fs.readFileSync(file, "utf8");
  const jsonStart = raw.indexOf("{");
  const jsonEnd = raw.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd < 0) return { file, totalInFile: 0, rows: [] };

  const kb = JSON.parse(raw.slice(jsonStart, jsonEnd + 1)) as {
    meta: { cols: string[] };
    rows: DgdaRow[];
  };

  const cols = kb.meta.cols;
  const idx = (name: string) => cols.indexOf(name);
  const mapped = kb.rows
    .map((row) => ({
      externalId: String(row[idx("id")] ?? ""),
      brand: String(row[idx("brand")] ?? ""),
      generic: String(row[idx("generic")] ?? ""),
      strength: row[idx("strength")] != null ? String(row[idx("strength")]) : null,
      form: row[idx("form")] != null ? String(row[idx("form")]) : null,
      company: row[idx("company")] != null ? String(row[idx("company")]) : null,
      dar: row[idx("dar")] != null ? String(row[idx("dar")]) : null,
      system: row[idx("system")] != null ? String(row[idx("system")]) : "Allopathic",
      useFor: row[idx("useFor")] != null ? String(row[idx("useFor")]) : null,
      priceBdt:
        row[idx("priceBdt")] != null && row[idx("priceBdt")] !== ""
          ? Number(row[idx("priceBdt")])
          : null,
    }))
    .filter((r) => r.externalId && (r.brand || r.generic));

  const cap =
    typeof limit === "number" && Number.isFinite(limit) && limit > 0
      ? Math.floor(limit)
      : mapped.length;

  return { file, totalInFile: mapped.length, rows: mapped.slice(0, cap) };
}
