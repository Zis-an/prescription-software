import { useEffect, useState, type FormEvent } from "react";
import type { QueueRow } from "../api/types";
import { useToast } from "../lib/toast";
import { sayName, stopAnnouncing, unlockSound } from "./announce";
import { getSpokenName, saveSpokenName, testVoice } from "./api";
import { QueueDialog } from "./QueueDialog";
import { refreshQueue } from "./store";
import type { QueueSetup, SpokenName } from "./types";

/** Only used when the server cannot be reached; otherwise the saved setup applies. */
const LOCAL: QueueSetup["voice"] = { on: true, online: false, speaker: "female", chime: false, repeat: 1, rate: 0.9, textEn: "", textBn: "", tellNext: false, nextEn: "", nextBn: "" };
const message = (e: unknown, or: string) => (e instanceof Error ? e.message : or);

/** Hear how a patient's name is called in Bangla, and correct its spelling. */
export function PronounceDialog({ chamberId, row, onClose }: { chamberId: string; row: QueueRow; onClose: () => void }) {
  const { toast } = useToast();
  const [loaded, setLoaded] = useState<SpokenName | null>(null);
  const [text, setText] = useState("");
  const [spell, setSpell] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    getSpokenName(row.id)
      .then((n) => {
        if (!live) return;
        setLoaded(n);
        setText(n.nameBn || n.suggested);
      })
      .catch((e) => live && setError(message(e, "Could not load the name")));
    return () => {
      live = false;
      stopAnnouncing();
    };
  }, [row.id]);

  const attempt = async (job: () => Promise<void>, or: string) => {
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e) {
      setError(message(e, or));
    } finally {
      setBusy(false);
    }
  };

  const convert = () =>
    spell.trim() &&
    attempt(async () => {
      setText((await getSpokenName(row.id, spell.trim())).suggested);
      setSpell("");
    }, "Could not convert the name");

  const listen = async () => {
    if (!loaded) return;
    unlockSound();
    setError("");
    const name = text.trim() || loaded.suggested;
    const used = await sayName(LOCAL, name, (signal) => testVoice({ chamberId, now: { serial: row.serial, name: loaded.name.slice(0, 120), nameBn: name.slice(0, 120) }, nameOnly: true }, signal));
    if (used === "none") setError("No Bangla voice is available right now. Check the internet connection and that the natural voice is on in Setup.");
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!loaded) return;
    const value = text.trim();
    // Left as suggested, the name stays automatic.
    void attempt(async () => {
      await saveSpokenName(row.id, value === loaded.suggested ? "" : value);
      void refreshQueue();
      toast("Pronunciation saved", "ok");
      onClose();
    }, "Could not save");
  };

  return (
    <QueueDialog title="Bangla pronunciation" onClose={onClose}>
      <form className="qd-form" onSubmit={save}>
        <p className="q-muted">How the waiting-room voice says {loaded?.name ?? row.patient?.name}. A saved spelling is also shown on the Bangla screen.</p>
        {!loaded && !error && <p className="q-muted">Loading…</p>}
        {loaded && (
          <>
            <label>
              Name in Bangla
              <input className="q-input" lang="bn" maxLength={120} value={text} placeholder={loaded.suggested} onChange={(e) => setText(e.target.value)} />
            </label>
            <div className="qs-field">
              <label htmlFor="q-spell">Or spell it as it sounds, in English letters</label>
              <span className="qs-btns">
                <input
                  id="q-spell"
                  className="q-input"
                  style={{ flex: 1, minWidth: 0 }}
                  maxLength={120}
                  value={spell}
                  placeholder="e.g. Raheema Begum"
                  onChange={(e) => setSpell(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    void convert();
                  }}
                />
                <button type="button" className="btn btn-secondary" disabled={busy || !spell.trim()} onClick={() => void convert()}>
                  Convert
                </button>
              </span>
            </div>
            <div className="qs-btns">
              <button type="button" className="btn btn-secondary" onClick={() => void listen()}>
                Listen
              </button>
              {text !== loaded.suggested && (
                <button type="button" className="btn btn-ghost" onClick={() => setText(loaded.suggested)}>
                  Use automatic spelling
                </button>
              )}
            </div>
          </>
        )}
        {error && (
          <p className="q-error" role="alert">
            {error}
          </p>
        )}
        <div className="qd-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy || !loaded}>
            Save
          </button>
        </div>
      </form>
    </QueueDialog>
  );
}
