import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  askHelper,
  clearHelperHistory,
  helperContacts,
  helperHistory,
} from "../api/client";
import type { HelperAskResult, HelperContact, HelperMessage } from "../api/types";
import { useToast } from "../lib/toast";

function speakText(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const cleaned = text
    .replace(/[•●]/g, "")
    .replace(/\n+/g, ". ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 480);
  const u = new SpeechSynthesisUtterance(cleaned);
  u.rate = 1.02;
  u.pitch = 1;
  window.speechSynthesis.speak(u);
}

function stopSpeaking() {
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

type Decorated = HelperMessage & {
  steps?: string[];
  libraryHits?: HelperAskResult["libraryHits"];
  suggestions?: string[];
};

const QUICK = [
  "How do I sync?",
  "Print came out blank",
  "Show a case study",
  "Open 3D heart",
  "Who is Super Admin?",
];

export function HelperDock() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"chat" | "contacts">("chat");
  const [voiceReply, setVoiceReply] = useState(false);
  const [listening, setListening] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Decorated[]>([]);
  const [contacts, setContacts] = useState<HelperContact[]>([]);
  const [lastSuggestions, setLastSuggestions] = useState<string[]>(QUICK);
  const listRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!open) {
      stopSpeaking();
      stopListening();
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [hist, cons] = await Promise.all([helperHistory(), helperContacts()]);
        if (!cancelled) {
          setMessages(
            hist.map((m) => {
              const meta = (m.meta || {}) as Record<string, unknown>;
              return {
                ...m,
                steps: Array.isArray(meta.steps) ? (meta.steps as string[]) : undefined,
                libraryHits: Array.isArray(meta.libraryHits)
                  ? (meta.libraryHits as HelperAskResult["libraryHits"])
                  : undefined,
                suggestions: Array.isArray(meta.suggestions)
                  ? (meta.suggestions as string[])
                  : undefined,
              };
            })
          );
          setContacts(cons);
        }
      } catch (err) {
        if (!cancelled) toast(err instanceof Error ? err.message : "Support failed to load", "err");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, toast]);

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open, tab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT") && draft.trim()) return;
      setOpen(false);
      stopSpeaking();
      stopListening();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, draft]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setDraft("");
    const localId = `local-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: localId,
        role: "user",
        content: message,
        replyMode: voiceReply ? "voice" : "text",
        createdAt: new Date().toISOString(),
      },
    ]);
    try {
      const result = await askHelper(message, voiceReply ? "voice" : "text");
      const decorated: Decorated = {
        ...result.reply,
        steps: result.steps,
        libraryHits: result.libraryHits,
        suggestions: result.suggestions,
      };
      setMessages((prev) => {
        const withoutLocal = prev.filter((m) => m.id !== localId);
        return [
          ...withoutLocal,
          {
            id: `${localId}-saved`,
            role: "user",
            content: message,
            replyMode: voiceReply ? "voice" : "text",
            createdAt: new Date().toISOString(),
          },
          decorated,
        ];
      });
      if (result.contacts?.length) setContacts(result.contacts);
      if (result.suggestions?.length) setLastSuggestions(result.suggestions);
      if (result.speak || voiceReply) speakText(result.reply.content);
    } catch (err) {
      // Network may have committed the ask — resync history instead of leaving a stale optimistic bubble.
      try {
        const hist = await helperHistory();
        setMessages(
          hist.map((m) => {
            const meta = (m.meta || {}) as Record<string, unknown>;
            return {
              ...m,
              steps: Array.isArray(meta.steps) ? (meta.steps as string[]) : undefined,
              libraryHits: Array.isArray(meta.libraryHits)
                ? (meta.libraryHits as HelperAskResult["libraryHits"])
                : undefined,
              suggestions: Array.isArray(meta.suggestions)
                ? (meta.suggestions as string[])
                : undefined,
            };
          })
        );
      } catch {
        setMessages((prev) => prev.filter((m) => m.id !== localId));
      }
      toast(err instanceof Error ? err.message : "Ask failed", "err");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function openLibraryHit(id: string) {
    setOpen(false);
    navigate(`/library?open=${encodeURIComponent(id)}`);
  }

  function startListening() {
    const SR =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognition }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition })
        .webkitSpeechRecognition;
    if (!SR) {
      toast("Voice input not supported in this browser", "err");
      return;
    }
    const rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev: SpeechRecognitionEvent) => {
      const said = ev.results[0]?.[0]?.transcript || "";
      if (said) void send(said);
    };
    rec.onerror = () => {
      setListening(false);
      toast("Microphone interrupted — try again", "err");
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      toast("Could not start microphone", "err");
    }
  }

  function stopListening() {
    try {
      recognitionRef.current?.stop();
    } catch {
      /* ignore */
    }
    recognitionRef.current = null;
    setListening(false);
  }

  return (
    <>
      <button
        type="button"
        className={`helper-fab ${open ? "open" : ""}`}
        aria-label={open ? "Close clinical support" : "Open clinical support"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "Close" : "Support"}
      </button>

      {open && (
        <aside className="helper-dock" aria-label="Clinical support">
          <header className="helper-head">
            <div>
              <strong>Clinical support</strong>
              <span className="muted">Guidance, Library links, and escalation contacts</span>
            </div>
            <div className="helper-seg" role="tablist" aria-label="Support panels">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "chat"}
                className={tab === "chat" ? "active" : ""}
                onClick={() => setTab("chat")}
              >
                Chat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "contacts"}
                className={tab === "contacts" ? "active" : ""}
                onClick={() => setTab("contacts")}
              >
                Contacts
              </button>
            </div>
          </header>

          {tab === "contacts" ? (
            <div className="helper-contacts">
              {contacts.length === 0 ? (
                <p className="muted">No admin contacts yet.</p>
              ) : (
                contacts.map((c) => (
                  <div key={c.id} className="helper-contact-card">
                    <strong>
                      {c.label}: {c.fullName}
                    </strong>
                    {c.phone && (
                      <a href={`tel:${c.phone}`} className="helper-phone">
                        {c.phone}
                      </a>
                    )}
                    {c.email && <span className="muted">{c.email}</span>}
                  </div>
                ))
              )}
              <p className="muted small">
                Lead with clinic name + screen (Queue / Workbench / Sync / Login).
              </p>
            </div>
          ) : (
            <>
              <div className="helper-messages" ref={listRef}>
                {messages.length === 0 && (
                  <div className="helper-bubble assistant">
                    <p>
                      Ask about sync, printing, OTP, Library content (guidelines, case studies, 3D
                      anatomy), or escalation contacts.
                    </p>
                    <div className="helper-chips">
                      {QUICK.map((q) => (
                        <button key={q} type="button" onClick={() => void send(q)}>
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`helper-bubble ${m.role === "user" ? "user" : "assistant"}`}
                  >
                    <div className="helper-bubble-body">{m.content}</div>
                    {m.role === "assistant" && m.steps && m.steps.length > 0 && (
                      <ol className="helper-steps">
                        {m.steps.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ol>
                    )}
                    {m.role === "assistant" && m.libraryHits && m.libraryHits.length > 0 && (
                      <div className="helper-hits">
                        {m.libraryHits.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            className="helper-hit"
                            onClick={() => openLibraryHit(h.id)}
                          >
                            <em>{h.kind.replace("_", " ")}</em>
                            {h.title}
                          </button>
                        ))}
                      </div>
                    )}
                    {m.role === "assistant" && (
                      <button
                        type="button"
                        className="helper-speak"
                        onClick={() => speakText(m.content)}
                      >
                        Speak
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="helper-compose">
                {lastSuggestions.length > 0 && (
                  <div className="helper-chips helper-chips-compose">
                    {lastSuggestions.slice(0, 4).map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={busy}
                        onClick={() => void send(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
                <label className="helper-toggle">
                  <input
                    type="checkbox"
                    checked={voiceReply}
                    onChange={(e) => setVoiceReply(e.target.checked)}
                  />
                  Voice reply
                </label>
                <div className="helper-row">
                  <textarea
                    rows={2}
                    placeholder="e.g. Sync stuck · blank print · chest pain case · 3D coronary"
                    value={draft}
                    disabled={busy}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send(draft);
                      }
                    }}
                  />
                  <div className="helper-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => (listening ? stopListening() : startListening())}
                    >
                      {listening ? "Stop mic" : "Mic"}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy || !draft.trim()}
                      onClick={() => void send(draft)}
                    >
                      {busy ? "…" : "Ask"}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  className="helper-clear"
                  disabled={busy}
                  onClick={() => {
                    void (async () => {
                      try {
                        await clearHelperHistory();
                        setMessages([]);
                        setLastSuggestions(QUICK);
                        stopSpeaking();
                        toast("Support chat cleared", "ok");
                      } catch (err) {
                        toast(err instanceof Error ? err.message : "Clear failed", "err");
                      }
                    })();
                  }}
                >
                  Clear chat
                </button>
              </div>
            </>
          )}
        </aside>
      )}
    </>
  );
}

interface SpeechRecognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}
