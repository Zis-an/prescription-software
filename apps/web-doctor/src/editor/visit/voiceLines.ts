import type { VitalKey } from "../sections/types";

export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const like = (a: string, b: string) => {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

export function vitalIn(said: string): { key: VitalKey; value: string } | null {
  // Bangla digits count too, and the 2 of "SpO2" is not the reading.
  const text = said.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6)).replace(/spo2/gi, "spo");
  const bp = /(\d{2,3})\s*\/\s*(\d{2,3})/.exec(text);
  if (bp) return { key: "bp", value: `${bp[1]}/${bp[2]}` };
  const n = /(\d+(?:\.\d+)?)/.exec(text)?.[1];
  if (!n) return null;
  if (/পালস|নাড়ি|নাড়ী|পাল্স|\bpulse\b/i.test(text)) return { key: "pulse", value: n };
  if (/ওজন|\bweight\b/i.test(text)) return { key: "weight", value: n };
  if (/উচ্চতা|\bheight\b/i.test(text)) return { key: "height", value: n };
  if (/তাপমাত্রা|জ্বর|\btemp(?:erature)?\b/i.test(text)) return { key: "temp", value: n };
  if (/অক্সিজেন|spo/i.test(text)) return { key: "spo2", value: n };
  if (/শ্বাস|\brr\b/i.test(text)) return { key: "rr", value: n };
  if (/সুগার|আরবিএস|\brbs\b/i.test(text)) return { key: "rbs", value: n };
  return null;
}

export function findLabel(rows: { label: string; i: number }[], text: string): number | "many" | null {
  const exact = rows.filter((r) => same(r.label, text));
  if (exact.length === 1) return exact[0].i;
  if (exact.length > 1) return "many";
  const loose = rows.filter((r) => like(r.label, text));
  if (loose.length === 1) return loose[0].i;
  if (loose.length > 1) return "many";
  return null;
}

/** The sections to look in: those with the exact line when any has it, so a loose match elsewhere does not win. */
export function exactFirst<K>(keys: K[], rowsOf: (k: K) => { label: string }[], text: string | undefined): K[] {
  if (!text) return keys;
  const exact = keys.filter((k) => rowsOf(k).some((r) => same(r.label, text)));
  return exact.length ? exact : keys;
}
