import { useId, useState, type FormEvent } from "react";
import { clinicToday } from "../../appointments/days";
import { Modal } from "../../editor/visit/Modal";
import type { About, Medicine, NewLine, Unit } from "./api";

export type Known = { name: string; dose: string };

/** Names only, to save typing. How often each is repeated is the doctor's to set. */
const TESTS = ["CBC", "ESR", "CRP", "SGPT (ALT)", "S. Creatinine", "Urine R/E", "TSH", "HbA1c", "Fasting blood sugar", "Lipid profile", "PT/INR", "S. Electrolytes", "Eye examination"];

/** Adds a long-term medicine with its start, or changes its name, disease and tests. */
export function MedicineDialog({ medicine, known, testNames, onAdd, onChange, onRemove, onClose }: {
  medicine: Medicine | null;
  /** Already written for this patient. */
  known: Known[];
  /** Tests this patient has results of. */
  testNames: string[];
  onAdd: (m: About & { id: string; start: NewLine }) => Promise<void>;
  onChange: (id: string, m: About) => Promise<void>;
  onRemove: (m: Medicine) => void;
  onClose: () => void;
}) {
  const listId = useId();
  const today = clinicToday();
  // Made once: a second click or a retry does not add it twice.
  const [ids] = useState(() => [crypto.randomUUID(), crypto.randomUUID()]);
  const [name, setName] = useState(medicine?.name ?? "");
  const [reason, setReason] = useState(medicine?.reason ?? "");
  const [day, setDay] = useState(today);
  const [dose, setDose] = useState("");
  const [tests, setTests] = useState(() => (medicine?.tests ?? []).map((t) => ({ ...t, key: crypto.randomUUID(), every: String(t.every) })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const names = [...new Map([...testNames, ...TESTS].map((n) => [n.trim().toLowerCase(), n.trim()])).values()];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Write the medicine's name");
    // A row left wholly empty is no test.
    const kept = tests.filter((t) => t.name.trim() || t.every.trim());
    if (kept.some((t) => !t.name.trim())) return setError("Write the test's name");
    const wrong = kept.find((t) => !/^\d+$/.test(t.every.trim()) || Number(t.every) < 1 || Number(t.every) > 60);
    if (wrong) return setError(`Write how often ${wrong.name.trim()} is repeated, from 1 to 60`);
    setBusy(true);
    setError("");
    const about: About = { name: name.trim(), reason: reason.trim(), tests: kept.map((t) => ({ name: t.name.trim(), every: Number(t.every), unit: t.unit })) };
    try {
      if (medicine) await onChange(medicine.id, about);
      else await onAdd({ ...about, id: ids[0], start: { id: ids[1], day, stopped: false, dose: dose.trim(), effect: "", sideEffects: "", note: "", testsDone: [] } });
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Could not save");
      setBusy(false);
    }
  };
  const set = (key: string, part: Partial<(typeof tests)[number]>) => setTests(tests.map((t) => (t.key === key ? { ...t, ...part } : t)));

  return (
    <Modal
      title={medicine ? `Edit: ${medicine.name}` : "Add long-term medicine"}
      onClose={onClose}
      dismissable={false}
      footer={
        <>
          {medicine && (
            <button type="button" className="pt-link lt-remove" disabled={busy} onClick={() => onRemove(medicine)}>
              Remove medicine
            </button>
          )}
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="lt-medicine" className="btn" disabled={busy}>
            {busy ? "Saving…" : medicine ? "Save" : "Add"}
          </button>
        </>
      }
    >
      <form id="lt-medicine" className="pt-form" onSubmit={(e) => void submit(e)}>
        {!medicine && known.length > 0 && (
          <div className="is-wide lt-picks">
            <span>From this patient's prescriptions</span>
            <div role="group" aria-label="From this patient's prescriptions">
              {known.map((k) => (
                <button
                  key={k.name}
                  type="button"
                  className={name === k.name ? "is-on" : ""}
                  aria-pressed={name === k.name}
                  onClick={() => {
                    setName(k.name);
                    setDose(k.dose);
                  }}
                >
                  {k.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="field">
          <span>Medicine *</span>
          <input autoFocus value={name} maxLength={160} autoComplete="off" placeholder="Tab. Methotrexate" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>For which disease</span>
          <input value={reason} maxLength={160} autoComplete="off" placeholder="Rheumatoid arthritis" onChange={(e) => setReason(e.target.value)} />
        </label>
        {!medicine && (
          <>
            <label className="field">
              <span>Dose</span>
              <input value={dose} maxLength={160} autoComplete="off" placeholder="10 mg weekly" onChange={(e) => setDose(e.target.value)} />
            </label>
            <label className="field">
              <span>Started on</span>
              <input type="date" required value={day} max={today} onChange={(e) => setDay(e.target.value)} />
            </label>
          </>
        )}
        <fieldset className="is-wide lt-repeat">
          <legend>Tests to repeat while taking it</legend>
          {tests.map((t) => (
            <div key={t.key}>
              <input list={listId} value={t.name} maxLength={120} autoComplete="off" placeholder="Test" aria-label="Test" onChange={(e) => set(t.key, { name: e.target.value })} />
              <span>every</span>
              <input inputMode="numeric" value={t.every} maxLength={2} autoComplete="off" aria-label={`How often: ${t.name || "test"}`} onChange={(e) => set(t.key, { every: e.target.value })} />
              <select value={t.unit} aria-label={`Weeks or months: ${t.name || "test"}`} onChange={(e) => set(t.key, { unit: e.target.value as Unit })}>
                <option value="weeks">weeks</option>
                <option value="months">months</option>
              </select>
              <button type="button" className="rxe-icon-btn" aria-label={`Take off ${t.name || "test"}`} onClick={() => setTests(tests.filter((x) => x.key !== t.key))}>
                ×
              </button>
            </div>
          ))}
          <datalist id={listId}>
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          {tests.length < 20 && (
            <button type="button" className="pt-link" onClick={() => setTests([...tests, { key: crypto.randomUUID(), name: "", every: "", unit: "months" }])}>
              + Add test
            </button>
          )}
        </fieldset>
        {error && (
          <p className="pt-error is-wide" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
