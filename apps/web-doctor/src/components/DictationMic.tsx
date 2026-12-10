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

  useEffect(() => {
    return () => {
      stopRequested.current = true;
      try {
        recRef.current?.abort?.();
        recRef.current?.stop();
      } catch {
        /* ignore */
      }
    };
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

  function startRecognition() {
    const SR = getSpeechRecognition();
    if (!SR) {
      toast("Voice dictation needs a microphone (desktop app or Chromium browser)", "err");
      return;
    }

    stopRequested.current = false;
    const rec = new SR();
    rec.lang = langRef.current;
    // Continuous + interim: catch longer phrases; we only commit finals.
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
      if (code === "no-speech") {
        toast("No speech heard — click Mic and speak again", "err");
      } else if (code === "audio-capture") {
        toast("Microphone unavailable — check Windows privacy settings", "err");
      } else if (code === "not-allowed") {
        toast("Microphone permission blocked", "err");
      } else if (code && code !== "aborted") {
        toast("Dictation error — try again", "err");
      }
      setListening(false);
    };

    rec.onnomatch = () => {
      toast("Didn't catch that — please repeat", "err");
    };

    rec.onend = () => {
      // Chromium often ends continuous sessions; auto-restart until user stops.
      if (!stopRequested.current) {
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
      setListening(false);
      recRef.current = null;
      toast("Could not start microphone", "err");
    }
  }

  function toggle(e: MouseEvent) {
    if (e.shiftKey) {
      cycleLang(e);
      return;
    }
    if (listening) {
      stopRequested.current = true;
      try {
        recRef.current?.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
      return;
    }
    startRecognition();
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
        toggle(e);
      }}
    >
      {listening ? "Listening" : `Mic·${langTag}`}
    </button>
  );
}
