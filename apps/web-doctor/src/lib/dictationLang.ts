/** Dictation language preference (Web Speech API BCP-47 tags). */

const KEY = "cos.doctor.dictationLang.v1";

export type DictationLang = "en-US" | "bn-BD";

export function loadDictationLang(): DictationLang {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === "bn-BD" || raw === "bn") return "bn-BD";
    return "en-US";
  } catch {
    return "en-US";
  }
}

export function saveDictationLang(lang: DictationLang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* ignore */
  }
}

export function toggleDictationLang(current: DictationLang): DictationLang {
  return current === "bn-BD" ? "en-US" : "bn-BD";
}

export function dictationLangLabel(lang: DictationLang): string {
  return lang === "bn-BD" ? "BN" : "EN";
}
