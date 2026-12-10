/** Simple pediatric mg/kg dose helper (doctor confirms before applying). */

export type PedDoseResult = {
  totalMg: number;
  doseText: string;
  detail: string;
};

/** Common liquid strengths (mg per 5 mL) for volume hint. */
export const PED_LIQUID_STRENGTHS: Array<{ label: string; mgPer5ml: number }> = [
  { label: "Paracetamol 120 mg/5 mL", mgPer5ml: 120 },
  { label: "Paracetamol 250 mg/5 mL", mgPer5ml: 250 },
  { label: "Amoxicillin 125 mg/5 mL", mgPer5ml: 125 },
  { label: "Amoxicillin 250 mg/5 mL", mgPer5ml: 250 },
  { label: "Ibuprofen 100 mg/5 mL", mgPer5ml: 100 },
];

export function isPediatricAge(ageYears: number | null | undefined): boolean {
  return ageYears != null && ageYears < 12;
}

export function computePedDose(opts: {
  weightKg: number;
  mgPerKg: number;
  liquidMgPer5ml?: number | null;
}): PedDoseResult | null {
  const w = Number(opts.weightKg);
  const m = Number(opts.mgPerKg);
  if (!Number.isFinite(w) || w <= 0 || w > 120) return null;
  if (!Number.isFinite(m) || m <= 0 || m > 100) return null;
  const totalMg = Math.round(w * m * 10) / 10;
  const liquid = opts.liquidMgPer5ml != null ? Number(opts.liquidMgPer5ml) : null;
  let doseText = `${totalMg} mg`;
  let detail = `${w} kg × ${m} mg/kg = ${totalMg} mg`;
  if (liquid && Number.isFinite(liquid) && liquid > 0) {
    const ml = Math.round((totalMg / liquid) * 5 * 10) / 10;
    doseText = `${ml} mL (${totalMg} mg)`;
    detail += ` · ≈ ${ml} mL of ${liquid} mg/5 mL`;
  }
  return { totalMg, doseText, detail };
}
