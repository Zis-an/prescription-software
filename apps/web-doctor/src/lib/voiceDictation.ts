/** Shared headset / mic dictation helpers for doctor panel fields. */

export type DictationMode = "text" | "number" | "sex";

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

export function getSpeechRecognition(): (new () => SpeechRec) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function normalizeSexTranscript(transcript: string): "male" | "female" | "others" | null {
  const t = transcript.toLowerCase().trim();
  if (/\b(female|woman|girl)\b/.test(t) || /^f$/.test(t)) return "female";
  if ((/\b(male|man|boy)\b/.test(t) || /^m$/.test(t)) && !/\bfemale\b/.test(t)) return "male";
  if (/\b(other|others|non[-\s]?binary|unspecified)\b/.test(t)) return "others";
  return null;
}

export function extractSpokenNumber(transcript: string): string | null {
  const m = String(transcript).replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return m ? m[0] : null;
}

export function formatDictationValue(
  transcript: string,
  mode: DictationMode,
  previous = ""
): string | null {
  const raw = transcript.trim();
  if (!raw) return null;
  if (mode === "sex") return normalizeSexTranscript(raw);
  if (mode === "number") return extractSpokenNumber(raw);
  return previous.trim() ? `${previous.trim()} ${raw}` : raw;
}
