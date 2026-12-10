import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  dictationLangLabel,
  loadDictationLang,
  saveDictationLang,
  toggleDictationLang,
  type DictationLang,
} from "../lib/dictationLang";
import { getOrgPublicCached } from "../lib/orgControls";
import {
  formatDictationValue,
  getSpeechRecognition,
  mergeDictationChunk,
  MIN_SPEECH_CONFIDENCE,
  pickBestAlternative,
  repairClinicalTranscript,
  type DictationMode,
  type SpeechRec,
} from "../lib/voiceDictation";
import { useToast } from "../lib/toast";

type Props = {
  mode?: DictationMode;
  /** Current controlled value (for append on text fields). */
  value?: string;
  onTranscript: (next: string) => void;
  label?: string;
  /** Prefer a language for this field (e.g. advice BN → bn-BD) without changing global prefs. */
  preferLang?: DictationLang;
};

const FATAL_SPEECH_ERRORS = new Set([
  "not-allowed",
  "service-not-allowed",
  "audio-capture",
  "network",
]);

async function ensureMicPermission(): Promise<boolean> {
  if (!navigator.mediaDevices?.getUserMedia) return true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

export function DictationMic({
  mode = "text",
  value = "",
  onTranscript,
  label,
  preferLang,
}: Props) {
  const { toast } = useToast();
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState<DictationLang>(() => preferLang || loadDictationLang());
  const recRef = useRef<SpeechRec | null>(null);
  const stopRequested = useRef(false);
  const fatalError = useRef(false);
  const valueRef = useRef(value);
  const langRef = useRef(lang);
  const modeRef = useRef(mode);
  const supported = !!getSpeechRecognition();
  const allowed = getOrgPublicCached().features.dictation;

  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    if (preferLang) setLang(preferLang);
  }, [preferLang]);

  function hardStop() {
    stopRequested.current = true;
    try {
      recRef.current?.abort?.();
      recRef.current?.stop();
    } catch {
      /* ignore */
    }
    recRef.current = null;
    setListening(false);
  }

  useEffect(() => {
    const onGlobalStop = () => hardStop();
    window.addEventListener("cos:stop-dictation", onGlobalStop);
    return () => {
      window.removeEventListener("cos:stop-dictation", onGlobalStop);
      hardStop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!allowed) return null;

  function cycleLang(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const next = toggleDictationLang(lang);
    setLang(next);
    if (!preferLang) saveDictationLang(next);
    toast(
      next === "bn-BD"
        ? "Dictation · বাংলা — keep speaking clearly; Shift+click to switch"
        : "Dictation · English — keep speaking clearly; Shift+click to switch",
      "ok"
    );
  }

  function applyFinalUtterance(raw: string, confidence: number) {
    if (confidence < MIN_SPEECH_CONFIDENCE) {
      toast("Unclear speech — please repeat a bit slower", "err");
      return;
    }
    const repaired = repairClinicalTranscript(raw, langRef.current);
    if (modeRef.current === "text") {
      const merged = mergeDictationChunk(valueRef.current, repaired);
      onTranscript(merged);
      valueRef.current = merged;
      return;
    }
    const next = formatDictationValue(repaired, modeRef.current, valueRef.current);
    if (next == null) {
      toast("Could not understand that — try again", "err");
      return;
    }
    onTranscript(next);
    valueRef.current = next;
  }

  async function startDesktopNativeDictation() {
    const dictate = window.clinicalOSDesktop?.dictateOnce;
    if (!dictate) return false;
    stopRequested.current = false;
    fatalError.current = false;
    setListening(true);
    toast(
      langRef.current.toLowerCase().startsWith("bn")
        ? "Listening (Windows) — speak now · বাংলা needs Windows language pack if available"
        : "Listening (Windows) — speak clearly, then pause",
      "ok"
    );
    try {
      const result = await dictate({ lang: langRef.current, seconds: 10 });
      if (stopRequested.current) return true;
      if (!result?.ok || !result.transcript?.trim()) {
        toast(result?.error || "No speech heard — click Mic and speak again", "err");
        return true;
      }
      // Desktop SAPI often omits confidence — treat as usable.
      applyFinalUtterance(result.transcript, 0.85);
      toast("Dictation captured", "ok");
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Windows dictation failed", "err");
    } finally {
      setListening(false);
      recRef.current = null;
    }
    return true;
  }

  async function startRecognition() {
    // Electron Chromium Web Speech almost always fails with "network" (Google STT is Chrome-only).
    // Prefer Windows System.Speech on desktop — works offline.
    if (await startDesktopNativeDictation()) return;

    const SR = getSpeechRecognition();
    if (!SR) {
      toast("Voice dictation needs a microphone (desktop app or Chromium browser)", "err");
      return;
    }

    const micOk = await ensureMicPermission();
    if (!micOk) {
      toast(
        "Microphone permission blocked — allow mic for this app in Windows Privacy → Microphone, then try again",
        "err"
      );
      return;
    }

    stopRequested.current = false;
    fatalError.current = false;
    const rec = new SR();
    rec.lang = langRef.current;
    // Continuous catches longer phrases; we only commit finals.
    // Fatal errors must set stopRequested so onend does not restart forever.
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;

    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const row = ev.results[i];
        if (!row?.isFinal) continue;
        const best = pickBestAlternative(row);
        if (!best) continue;
        applyFinalUtterance(best.transcript, best.confidence);
      }
    };

    rec.onerror = (ev) => {
      const code = String(ev?.error || "");
      if (code === "aborted") return;
      if (FATAL_SPEECH_ERRORS.has(code) || code === "not-allowed") {
        fatalError.current = true;
        stopRequested.current = true;
      }
      if (code === "no-speech") {
        // Common end-of-utterance signal in continuous mode — do not spam; allow restart.
        return;
      }
      if (code === "audio-capture") {
        toast("Microphone unavailable — check Windows Privacy → Microphone", "err");
      } else if (code === "not-allowed" || code === "service-not-allowed") {
        toast(
          "Microphone permission blocked — allow mic for Clinical OS / this browser, then click Mic again",
          "err"
        );
      } else if (code === "network") {
        toast(
          "Browser speech needs Chrome’s online service. In the desktop app, restart Clinical OS to use Windows offline dictation — or open doctor in Chrome.",
          "err"
        );
      } else if (code) {
        toast("Dictation error — click Mic to stop, then try again", "err");
        // Unknown errors: stop the restart loop to avoid toast storms.
        fatalError.current = true;
        stopRequested.current = true;
      }
      setListening(false);
    };

    rec.onnomatch = () => {
      toast("Didn't catch that — please repeat", "err");
    };

    rec.onend = () => {
      if (!stopRequested.current && !fatalError.current) {
        try {
          rec.start();
          return;
        } catch {
          /* fall through */
        }
      }
      setListening(false);
      recRef.current = null;
    };

    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
      toast(
        langRef.current === "bn-BD"
          ? "Listening (বাংলা) — click Mic to stop"
          : "Listening — speak clearly; click Mic to stop",
        "ok"
      );
    } catch {
      hardStop();
      toast("Could not start microphone", "err");
    }
  }

  function toggle(e: MouseEvent) {
    if (e.shiftKey) {
      cycleLang(e);
      return;
    }
    if (listening) {
      hardStop();
      return;
    }
    void startRecognition();
  }

  const langTag = dictationLangLabel(lang);

  if (!supported) {
    return (
      <button
        type="button"
        className="voice-mic"
        title="Voice dictation unavailable in this browser"
        disabled
      >
        Mic
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`voice-mic ${listening ? "listening" : ""}`}
      aria-pressed={listening}
      aria-label={label || "Dictate into this field"}
      title={
        listening
          ? "Listening… click to stop"
          : `Dictate (${lang}) — click start · Shift+click EN/BN · speak clearly, pause between phrases`
      }
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(e);
      }}
    >
      {listening ? "Listening" : `Mic·${langTag}`}
    </button>
  );
}
