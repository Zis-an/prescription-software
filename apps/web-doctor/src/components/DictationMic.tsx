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
  type DictationMode,
} from "../lib/voiceDictation";
import { useToast } from "../lib/toast";

type Props = {
  mode?: DictationMode;
  /** Current controlled value (for append on text fields). */
  value?: string;
  onTranscript: (next: string) => void;
  label?: string;
};

export function DictationMic({ mode = "text", value = "", onTranscript, label }: Props) {
  const { toast } = useToast();
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState<DictationLang>(() => loadDictationLang());
  const recRef = useRef<{ stop: () => void } | null>(null);
  const supported = !!getSpeechRecognition();
  const allowed = getOrgPublicCached().features.dictation;

  useEffect(() => {
    return () => {
      try {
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
    saveDictationLang(next);
    toast(
      next === "bn-BD"
        ? "Dictation · বাংলা (bn-BD) — Shift+click Mic to switch"
        : "Dictation · English (en-US) — Shift+click Mic to switch",
      "ok"
    );
  }

  function toggle(e: MouseEvent) {
    if (e.shiftKey) {
      cycleLang(e);
      return;
    }
    const SR = getSpeechRecognition();
    if (!SR) {
      toast("Voice dictation needs a microphone (desktop app or Chromium browser)", "err");
      return;
    }
    if (listening) {
      try {
        recRef.current?.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
      return;
    }

    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const said = ev.results[0]?.[0]?.transcript || "";
      const next = formatDictationValue(said, mode, value);
      if (next == null) {
        toast("Could not understand that — try again", "err");
        return;
      }
      onTranscript(next);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      toast("Could not start microphone", "err");
    }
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
          : `Dictate (${lang}) — click to start · Shift+click to switch EN/BN`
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
