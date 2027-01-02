import { useState, type FormEvent } from "react";
import { clinicToday } from "../../appointments/days";
import { Modal } from "../../editor/visit/Modal";
import type { Line, Medicine, NewLine } from "./api";
import { doseNow } from "./log";

export type LineKind = "start" | "review" | "stop" | "again";

const TITLE: Record<LineKind, string> = { start: "Started", review: "Record", stop: "Stop", again: "Start again" };
const EFFECTS = ["Much better", "Better", "Same", "Worse"];
const SIDE_EFFECTS = ["None", "Nausea", "Rash", "Mouth ulcer", "Dizziness"];

/** One line of the log: the dose and what was found, stopping, or starting again. */
export function LineDialog({ kind, medicine: m, change, onSave, onClose }: {
  kind: LineKind;
  medicine: Medicine;
  change?: Line;
  onSave: (line: NewLine) => Promise<void>;
  onClose: () => void;
}) {
  const today = clinicToday();
  // Made once: a second click or a retry does not record it twice.
  const [id] = useState(() => change?.id ?? crypto.randomUUID());
  const [day, setDay] = useState(change?.day ?? today);
  const [dose, setDose] = useState(change ? (change.dose ?? "") : doseNow(m));
  const [effect, setEffect] = useState(change?.effect ?? "");
  const [sideEffects, setSideEffects] = useState(change?.sideEffects ?? "");
  const [note, setNote] = useState(change?.note ?? "");
  const [tests, setTests] = useState<string[]>(change?.testsDone ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stop = kind === "stop";
  const starts = kind === "start" || kind === "again";
  // A test taken off the medicine since stays on its old line.
  const names = [...new Set([...m.tests.map((t) => t.name), ...(change?.testsDone ?? [])])];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave({ id, day, stopped: stop, dose: stop ? "" : dose.trim(), effect: effect.trim(), sideEffects: sideEffects.trim(), note: note.trim(), testsDone: tests });
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Could not save");
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`${change ? "Change" : TITLE[kind]}: ${m.name}`}
      onClose={onClose}
      dismissable={false}
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="lt-line" className="btn" disabled={busy}>
            {busy ? "Saving…" : stop && !change ? "Stop medicine" : "Save"}
          </button>
        </>
      }
    >
      <form id="lt-line" className="pt-form" onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>{stop ? "Stopped on" : starts ? "Started on" : "Date"}</span>
          <input type="date" required value={day} max={today} min={kind === "start" ? undefined : m.entries[0].day} onChange={(e) => setDay(e.target.value)} />
        </label>
        {!stop && (
          <label className="field">
            <span>{starts ? "Dose" : "Dose from now"}</span>
            <input autoFocus={!change} value={dose} maxLength={160} autoComplete="off" placeholder="15 mg weekly" onChange={(e) => setDose(e.target.value)} />
          </label>
        )}
        {!starts && (
          <>
            <Picks label="Effect" hint="Better, pain score 3" value={effect} options={EFFECTS} max={120} onChange={setEffect} />
            <Picks label="Side effects" hint="Nausea, rash" value={sideEffects} options={SIDE_EFFECTS} max={300} many onChange={setSideEffects} />
          </>
        )}
        {names.length > 0 && (
          <fieldset className="is-wide lt-done">
            <legend>Tests done on this date</legend>
            {names.map((n) => (
              <label key={n}>
                <input type="checkbox" checked={tests.includes(n)} onChange={(e) => setTests(e.target.checked ? [...tests, n] : tests.filter((t) => t !== n))} /> {n}
              </label>
            ))}
            <small>Results written in a prescription or under Lab results with the same name are found by themselves.</small>
          </fieldset>
        )}
        <label className="field is-wide">
          <span>{stop ? "Why it was stopped" : "Note"}</span>
          <input autoFocus={stop && !change} value={note} maxLength={500} autoComplete="off" placeholder={stop ? "Liver test high" : "Why the dose was changed"} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && (
          <p className="pt-error is-wide" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/** Free text with the usual answers to press. `many`: they add up, except "None". */
function Picks({ label, hint, value, options, max, many = false, onChange }: { label: string; hint: string; value: string; options: string[]; max: number; many?: boolean; onChange: (v: string) => void }) {
  const has = value.split(",").map((x) => x.trim()).filter(Boolean);
  const on = (o: string) => has.some((x) => x.toLowerCase() === o.toLowerCase());
  const press = (o: string) => {
    if (on(o)) return onChange(has.filter((x) => x.toLowerCase() !== o.toLowerCase()).join(", "));
    onChange(many && o !== "None" ? [...has.filter((x) => x.toLowerCase() !== "none"), o].join(", ") : o);
  };
  return (
    <div className="is-wide lt-picks">
      <label className="field">
        <span>{label}</span>
        <input value={value} maxLength={max} autoComplete="off" placeholder={hint} onChange={(e) => onChange(e.target.value)} />
      </label>
      <div role="group" aria-label={`Usual: ${label}`}>
        {options.map((o) => (
          <button key={o} type="button" className={on(o) ? "is-on" : ""} aria-pressed={on(o)} onClick={() => press(o)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
