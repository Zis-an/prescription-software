import type { Patient, RxLineDraft } from "../api/types";

const PENICILLIN_RE =
  /\b(penicillin|amoxicillin|ampicillin|flucloxacillin|cloxacillin|piperacillin|benzathine|phenoxymethylpenicillin)\b/i;
const NSAID_RE = /\b(ibuprofen|naproxen|diclofenac|ketorolac|mefenamic|aceclofenac|nsaid)\b/i;
const SULFA_RE = /\b(sulfa|sulfamethoxazole|co-?trimoxazole)\b/i;

export function cdssAlerts(patient: Patient | null, lines: RxLineDraft[]): string[] {
  if (!patient) return [];
  const allergies = (patient.allergies || []).map((a) => a.toLowerCase());
  const hits: string[] = [];
  const hasPenAllergy = allergies.some((a) => /penicillin|beta-?lactam/.test(a));
  const hasNsaidAllergy = allergies.some((a) => /nsaid|ibuprofen|aspirin|asa/.test(a));
  const hasSulfaAllergy = allergies.some((a) => /sulfa|sulfonamide/.test(a));

  for (const line of lines) {
    const hay = `${line.brand} ${line.generic}`;
    if (hasPenAllergy && PENICILLIN_RE.test(hay)) {
      hits.push(`Penicillin-class risk: ${line.brand} (${line.generic})`);
    }
    if (hasNsaidAllergy && NSAID_RE.test(hay)) {
      hits.push(`NSAID allergy risk: ${line.brand}`);
    }
    if (hasSulfaAllergy && SULFA_RE.test(hay)) {
      hits.push(`Sulfa allergy risk: ${line.brand}`);
    }
  }
  return [...new Set(hits)];
}
