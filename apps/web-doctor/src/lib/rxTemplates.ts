export type TemplateMed = {
  query: string;
  dose: string;
  frequency: string;
  durationDays: number;
  instruction: string;
  instructionBn?: string;
};

export type RxTemplate = {
  id: string;
  label: string;
  specialty: string;
  chiefComplaint: string;
  diagnosis: string;
  advice: string;
  adviceBn: string;
  followUpDays: number | null;
  meds: TemplateMed[];
};

export const RX_TEMPLATES: RxTemplate[] = [
  {
    id: "uri",
    label: "URI / Pharyngitis",
    specialty: "General",
    chiefComplaint: "Sore throat, mild fever for 2–3 days",
    diagnosis: "Acute pharyngitis / upper respiratory tract infection",
    advice: "Warm saline gargle. Rest. Return if high fever or difficulty swallowing.",
    adviceBn: "গরম লবণ পানি দিয়ে গলা কুলি করুন। বিশ্রাম নিন। জ্বর বা গিলতে কষ্ট হলে ফিরে আসুন।",
    followUpDays: 7,
    meds: [
      {
        query: "Azithromycin 500",
        dose: "1 tablet",
        frequency: "Once daily",
        durationDays: 3,
        instruction: "1 hour before meal",
        instructionBn: "খাবারের ১ ঘণ্টা আগে",
      },
      {
        query: "Paracetamol 500",
        dose: "1 tablet",
        frequency: "Every 6 hours as needed",
        durationDays: 3,
        instruction: "After food",
        instructionBn: "খাবারের পরে",
      },
    ],
  },
  {
    id: "dm-fu",
    label: "DM follow-up",
    specialty: "Medicine",
    chiefComplaint: "Routine diabetes follow-up",
    diagnosis: "Type 2 Diabetes Mellitus — stable",
    advice: "Diet control. Walk 30 minutes daily. Do not skip medicines.",
    adviceBn: "খাদ্য নিয়ন্ত্রণ করুন। প্রতিদিন ৩০ মিনিট হাঁটুন। ওষুধ বাদ দেবেন না।",
    followUpDays: 30,
    meds: [
      {
        query: "Metformin 500",
        dose: "1 tablet",
        frequency: "Twice daily",
        durationDays: 30,
        instruction: "With meals",
        instructionBn: "খাবারের সাথে",
      },
    ],
  },
  {
    id: "htn",
    label: "HTN review",
    specialty: "Medicine",
    chiefComplaint: "Blood pressure check / headache",
    diagnosis: "Essential hypertension — review",
    advice: "Check BP at home. Low-salt diet. Continue antihypertensives.",
    adviceBn: "বাড়িতে রক্তচাপ মাপুন। কম লবণ খান। ওষুধ চালিয়ে যান।",
    followUpDays: 14,
    meds: [
      {
        query: "Amlodipine 5",
        dose: "1 tablet",
        frequency: "Once daily",
        durationDays: 30,
        instruction: "Morning",
        instructionBn: "সকালে",
      },
    ],
  },
  {
    id: "gerd",
    label: "GERD / Dyspepsia",
    specialty: "General",
    chiefComplaint: "Burning in chest / upper abdomen after meals",
    diagnosis: "Gastroesophageal reflux / dyspepsia",
    advice: "Avoid spicy food late at night. Elevate head of bed. Review if vomiting blood.",
    adviceBn: "রাতে ঝাল খাবার এড়ান। মাথা উঁচু করে ঘুমান। রক্তবমি হলে জানান।",
    followUpDays: 14,
    meds: [
      {
        query: "Pantoprazole 40",
        dose: "1 tablet",
        frequency: "Once daily",
        durationDays: 14,
        instruction: "Before breakfast",
        instructionBn: "সকালের খাবারের আগে",
      },
    ],
  },
  {
    id: "allergic-rhinitis",
    label: "Allergic rhinitis",
    specialty: "General",
    chiefComplaint: "Sneezing, runny nose, itchy eyes",
    diagnosis: "Allergic rhinitis",
    advice: "Avoid dust and smoke. Use antihistamine as directed.",
    adviceBn: "ধুলা ও ধোঁয়া এড়ান। নির্দেশ অনুযায়ী অ্যান্টিহিস্টামিন খান।",
    followUpDays: 14,
    meds: [
      {
        query: "Fexofenadine 120",
        dose: "1 tablet",
        frequency: "Once daily",
        durationDays: 7,
        instruction: "Evening",
        instructionBn: "সন্ধ্যায়",
      },
    ],
  },
  {
    id: "asthma-exacerbation",
    label: "Asthma flare",
    specialty: "Medicine",
    chiefComplaint: "Wheeze / shortness of breath",
    diagnosis: "Bronchial asthma — acute exacerbation",
    advice: "Use inhaler correctly. Seek care if SpO₂ drops or speech is difficult.",
    adviceBn: "ইনহেলার সঠিকভাবে ব্যবহার করুন। শ্বাসকষ্ট বাড়লে দ্রুত চিকিৎসা নিন।",
    followUpDays: 7,
    meds: [
      {
        query: "Salbutamol inhaler",
        dose: "2 puffs",
        frequency: "Every 6 hours as needed",
        durationDays: 7,
        instruction: "As needed for wheeze",
        instructionBn: "শ্বাসকষ্টে প্রয়োজনে",
      },
    ],
  },
];

export const ADVICE_PAIRS = [
  {
    id: "rest",
    label: "Rest + fluids",
    en: "Rest. Drink plenty of fluids. Return if symptoms worsen.",
    bn: "বিশ্রাম নিন। প্রচুর পানি পান করুন। লক্ষণ বাড়লে ফিরে আসুন।",
  },
  {
    id: "diet",
    label: "Diet + walk",
    en: "Diet control. Walk 30 minutes daily.",
    bn: "খাদ্য নিয়ন্ত্রণ করুন। প্রতিদিন ৩০ মিনিট হাঁটুন।",
  },
  {
    id: "salt",
    label: "Low salt",
    en: "Low-salt diet. Check blood pressure at home.",
    bn: "কম লবণ খান। বাড়িতে রক্তচাপ মাপুন।",
  },
];

export const FOLLOWUP_CHIPS = [
  { days: 3, label: "3d" },
  { days: 7, label: "1w" },
  { days: 14, label: "2w" },
  { days: 30, label: "1m" },
  { days: null, label: "Clear" },
];

/** @deprecated Import FREQ_OPTIONS / FREQS from `./frequency` instead. */
export { FREQS, FREQ_OPTIONS } from "./frequency";
export const DAY_CHIPS = [3, 5, 7, 10, 14, 30];
export const INSTR_CHIPS = [
  { en: "After food", bn: "খাবারের পরে" },
  { en: "Before food", bn: "খাবারের আগে" },
  { en: "With meals", bn: "খাবারের সাথে" },
  { en: "At bedtime", bn: "ঘুমানোর আগে" },
  { en: "As directed", bn: "নির্দেশ অনুযায়ী" },
];

export function templateById(id: string) {
  return RX_TEMPLATES.find((t) => t.id === id) || null;
}

/** Local calendar YYYY-MM-DD (avoid UTC off-by-one from toISOString). */
export function addDaysIso(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
