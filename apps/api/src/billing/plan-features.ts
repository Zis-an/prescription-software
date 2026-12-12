/** Feature keys shared by SubscriptionPlan.features JSON and org.controls /org/public. */

export const PLAN_FEATURE_KEYS = [
  "helper",
  "helperDiagnose",
  "library",
  "dictation",
  "anatomy3d",
  "medicineSearch",
  "prescriptionSign",
  "patientRegister",
  "queue",
  "share",
  "print",
  "syncPush",
] as const;

export type PlanFeatureKey = (typeof PLAN_FEATURE_KEYS)[number];

export type PlanFeatures = Record<PlanFeatureKey, boolean>;

export const ALL_FEATURES_ON: PlanFeatures = {
  helper: true,
  helperDiagnose: true,
  library: true,
  dictation: true,
  anatomy3d: true,
  medicineSearch: true,
  prescriptionSign: true,
  patientRegister: true,
  queue: true,
  share: true,
  print: true,
  syncPush: true,
};

export const ALL_FEATURES_OFF: PlanFeatures = {
  helper: false,
  helperDiagnose: false,
  library: false,
  dictation: false,
  anatomy3d: false,
  medicineSearch: false,
  prescriptionSign: false,
  patientRegister: false,
  queue: false,
  share: false,
  print: false,
  syncPush: false,
};

export function asPlanFeatures(raw: unknown, fallback: PlanFeatures = ALL_FEATURES_ON): PlanFeatures {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...fallback };
  for (const key of PLAN_FEATURE_KEYS) {
    if (typeof src[key] === "boolean") out[key] = src[key] as boolean;
  }
  return out;
}

export function andFeatures(a: PlanFeatures, b: PlanFeatures): PlanFeatures {
  const out = { ...ALL_FEATURES_OFF };
  for (const key of PLAN_FEATURE_KEYS) {
    out[key] = a[key] === true && b[key] === true;
  }
  return out;
}

export function inviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 8; i += 1) {
    s += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return s;
}
