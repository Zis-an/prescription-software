/** Plain-language medicine frequency for doctors + patients (EN / BN). */

export type FreqLocale = "en" | "bn" | "both";

export type FreqOption = {
  /** Canonical value stored on Rx lines (English plain words). */
  value: string;
  labelEn: string;
  labelBn: string;
  /** Old clinic abbreviations still accepted when loading saved data. */
  aliases: string[];
};

export const FREQ_OPTIONS: FreqOption[] = [
  {
    value: "Once daily",
    labelEn: "Once daily",
    labelBn: "দিনে ১ বার",
    aliases: ["OD", "od", "1x daily", "once a day", "daily", "every day"],
  },
  {
    value: "Twice daily",
    labelEn: "Twice daily",
    labelBn: "দিনে ২ বার",
    aliases: ["BID", "BD", "bd", "2x daily", "twice a day", "two times daily"],
  },
  {
    value: "Three times daily",
    labelEn: "Three times daily",
    labelBn: "দিনে ৩ বার",
    aliases: ["TID", "TDS", "tds", "3x daily", "three times a day"],
  },
  {
    value: "Four times daily",
    labelEn: "Four times daily",
    labelBn: "দিনে ৪ বার",
    aliases: ["QID", "QDS", "qds", "4x daily", "four times a day"],
  },
  {
    value: "Every 6 hours as needed",
    labelEn: "Every 6 hours as needed",
    labelBn: "প্রয়োজনে প্রতি ৬ ঘণ্টায়",
    aliases: ["q6h PRN", "Q6H PRN", "PRN q6h", "SOS", "PRN", "as needed", "when needed"],
  },
  {
    value: "Every 8 hours",
    labelEn: "Every 8 hours",
    labelBn: "প্রতি ৮ ঘণ্টায়",
    aliases: ["q8h", "Q8H", "every 8 hrs"],
  },
  {
    value: "At bedtime",
    labelEn: "At bedtime",
    labelBn: "ঘুমানোর সময়",
    aliases: ["HS", "QHS", "night", "OD night", "at night"],
  },
  {
    value: "Immediately (one dose)",
    labelEn: "Immediately (one dose)",
    labelBn: "এখনই (এক ডোজ)",
    aliases: ["STAT", "stat", "now", "immediate"],
  },
];

/** @deprecated Prefer FREQ_OPTIONS — kept for call sites that map values. */
export const FREQS = FREQ_OPTIONS.map((o) => o.value);

export function normalizeFrequency(raw: unknown): string {
  const t = String(raw || "").trim();
  if (!t) return FREQ_OPTIONS[0].value;
  const lower = t.toLowerCase();
  const hit = FREQ_OPTIONS.find(
    (o) =>
      o.value.toLowerCase() === lower ||
      o.labelBn === t ||
      o.aliases.some((a) => a.toLowerCase() === lower)
  );
  return hit?.value || t;
}

export function formatFrequency(raw: unknown, locale: FreqLocale = "both"): string {
  const value = normalizeFrequency(raw);
  const opt = FREQ_OPTIONS.find((o) => o.value === value);
  if (!opt) return String(raw || "").trim();
  if (locale === "en") return opt.labelEn;
  if (locale === "bn") return opt.labelBn;
  return `${opt.labelEn} · ${opt.labelBn}`;
}

export function formatDurationDays(days: unknown, locale: FreqLocale = "both"): string {
  const n = Math.max(1, Math.floor(Number(days) || 1));
  const en = n === 1 ? "1 day" : `${n} days`;
  const bn = `${n} দিন`;
  if (locale === "en") return en;
  if (locale === "bn") return bn;
  return `${en} · ${bn}`;
}

export function freqLocaleFromPad(locale?: string): FreqLocale {
  const v = String(locale || "en").toLowerCase();
  if (v === "bn") return "bn";
  if (v === "both") return "both";
  return "en";
}
