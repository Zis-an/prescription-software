/** Lab attach helpers — quick picks, flag inference, CDSS condition hints. */

export type LabLike = {
  name: string;
  value: string;
  unit?: string | null;
  flag?: string | null;
  observedAt?: string;
};

export const LAB_QUICK: Array<{ name: string; unit: string; hint?: string }> = [
  { name: "Creatinine", unit: "mg/dL", hint: "renal" },
  { name: "eGFR", unit: "mL/min", hint: "renal" },
  { name: "HbA1c", unit: "%", hint: "diabetes" },
  { name: "RBS", unit: "mg/dL", hint: "diabetes" },
  { name: "FBS", unit: "mg/dL", hint: "diabetes" },
  { name: "ALT", unit: "U/L", hint: "hepatic" },
  { name: "AST", unit: "U/L", hint: "hepatic" },
  { name: "CRP", unit: "mg/L" },
  { name: "Hb", unit: "g/dL" },
  { name: "TSH", unit: "mIU/L" },
];

function num(value: string): number | null {
  const m = String(value).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

/** Infer H/L/N when the doctor leaves flag blank. */
export function inferLabFlag(name: string, value: string, unit?: string): string | null {
  const n = num(value);
  if (n == null) return null;
  const hay = `${name} ${unit || ""}`.toLowerCase();

  if (/egfr/.test(hay)) {
    if (n < 60) return "L";
    if (n >= 90) return "N";
    return "L"; // 60–89 mild reduction — still call out
  }
  if (/creatinine|creat/.test(hay)) {
    // Serum creatinine mg/dL typical adult
    if (/µmol|umol/.test(hay)) {
      if (n > 115) return "H";
      if (n < 45) return "L";
      return "N";
    }
    if (n > 1.3) return "H";
    if (n < 0.5) return "L";
    return "N";
  }
  if (/hba1c|a1c/.test(hay)) {
    if (n >= 6.5) return "H";
    if (n < 4) return "L";
    return "N";
  }
  if (/\brbs\b|random.*gluc|glucose/.test(hay)) {
    if (n >= 200) return "H";
    if (n < 70) return "L";
    return "N";
  }
  if (/\bfbs\b|fasting.*gluc/.test(hay)) {
    if (n >= 126) return "H";
    if (n < 70) return "L";
    return "N";
  }
  if (/\balt\b|\bast\b|sgpt|sgot/.test(hay)) {
    if (n > 40) return "H";
    if (n < 5) return "L";
    return "N";
  }
  if (/\bcrp\b/.test(hay)) {
    if (n > 10) return "H";
    return "N";
  }
  if (/\bhb\b|haemoglobin|hemoglobin/.test(hay)) {
    if (n < 11) return "L";
    if (n > 17.5) return "H";
    return "N";
  }
  if (/\btsh\b/.test(hay)) {
    if (n > 4.5) return "H";
    if (n < 0.4) return "L";
    return "N";
  }
  return null;
}

export type LabOrganHint = {
  renal: boolean;
  hepatic: boolean;
  diabetes: boolean;
  messages: string[];
};

/** Derive organ-system hints from recent labs for CDSS / auto-flags. */
export function summarizeLabHints(labs: LabLike[]): LabOrganHint {
  const messages: string[] = [];
  let renal = false;
  let hepatic = false;
  let diabetes = false;

  for (const lab of labs) {
    const hay = lab.name.toLowerCase();
    const flag = (lab.flag || inferLabFlag(lab.name, lab.value, lab.unit || undefined) || "").toUpperCase();
    const n = num(lab.value);

    if (/creatinine|creat|egfr|urea|bun/.test(hay)) {
      if (flag === "H" || flag === "L" || (n != null && /egfr/.test(hay) && n < 60)) {
        renal = true;
        messages.push(`Lab · renal signal: ${lab.name} ${lab.value}${lab.unit ? ` ${lab.unit}` : ""}`);
      }
    }
    if (/\balt\b|\bast\b|sgpt|sgot|bilirubin|alp\b/.test(hay) && (flag === "H" || (n != null && n > 40))) {
      hepatic = true;
      messages.push(`Lab · hepatic signal: ${lab.name} ${lab.value}${lab.unit ? ` ${lab.unit}` : ""}`);
    }
    if (/hba1c|a1c|\brbs\b|\bfbs\b|glucose/.test(hay) && (flag === "H" || (n != null && /hba1c|a1c/.test(hay) && n >= 6.5))) {
      diabetes = true;
      messages.push(`Lab · glycemic signal: ${lab.name} ${lab.value}${lab.unit ? ` ${lab.unit}` : ""}`);
    }
  }

  return { renal, hepatic, diabetes, messages: [...new Set(messages)].slice(0, 6) };
}

/** Suggest condition chips from abnormal labs (doctor still confirms). */
export function suggestedConditionsFromLabs(labs: LabLike[]): string[] {
  const h = summarizeLabHints(labs);
  const out: string[] = [];
  if (h.renal) out.push("CKD");
  if (h.hepatic) out.push("Hepatic impairment");
  return out;
}
