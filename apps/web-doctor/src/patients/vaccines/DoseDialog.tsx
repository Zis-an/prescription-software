import { useId, useState, type FormEvent } from "react";
import { clinicToday } from "../../appointments/days";
import { Modal } from "../../editor/visit/Modal";
import type { Details, NewDose } from "./api";
import { add, isEarlyMr, MR_EARLY, OTHERS, type Given, type Person, type ScheduledDose } from "./schedule";

export type Asked = { doses: ScheduledDose[] } | { other: true } | { change: Given };

/** Records doses given at one visit, one other vaccine by name, or changes a recorded dose. */
export function DoseDialog({ asked, person, onSave, onChange, onClose }: {
  asked: Asked;
  person: Person;
  onSave: (items: NewDose[]) => Promise<void>;
  onChange: (id: string, d: Details) => Promise<void>;
  onClose: () => void;
}) {
  const listId = useId();
  const today = clinicToday();
  const was = "change" in asked ? asked.change : null;
  const doses = "doses" in asked ? asked.doses : [];
  // Ids are made once: a second click or a retry does not record it twice.
  const [ids] = useState(() => (doses.length ? doses : [null]).map(() => crypto.randomUUID()));
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [unknown, setUnknown] = useState(!!was && !was.givenOn);
  const [givenOn, setGivenOn] = useState(was?.givenOn ?? today);
  const [nextOn, setNextOn] = useState(was?.nextOn ?? "");
  // Each vaccine of a visit has its own brand and batch.
  const [vials, setVials] = useState(() => ids.map(() => ({ brand: was?.brand ?? "", batchNo: was?.batchNo ?? "" })));
  const [place, setPlace] = useState(was?.place ?? "");
  const [note, setNote] = useState(was?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const many = doses.length > 1;
  const on = unknown ? null : givenOn;
  const early = doses.some((d) => isEarlyMr(person, d, on));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if ("other" in asked && !name.trim()) return setError("Write the vaccine's name");
    if ("other" in asked && number.trim() && !(Number.isInteger(Number(number)) && Number(number) >= 1 && Number(number) <= 20)) return setError("The dose is a number from 1 to 20");
    if (was && isEarlyMr(person, was, on)) return setError("MR before 9 months is an extra dose, not dose 1. Remove this one and record it again with its date.");
    setBusy(true);
    setError("");
    const shared = { givenOn: unknown ? null : givenOn, nextOn: many ? null : nextOn || null, place: place.trim(), note: note.trim() };
    try {
      if (was) await onChange(was.id, { ...shared, ...vials[0] });
      else if (doses.length) await onSave(doses.map((d, i) => ({ id: ids[i], ...(isEarlyMr(person, d, on) ? MR_EARLY : { code: d.code, name: d.name, dose: d.dose }), ...shared, ...vials[i] })));
      else {
        // Hepatitis B follows its course, so its next dose is worked out.
        const hepb = /^hep(?:atitis)?[\s.-]*b$/i.test(name.trim());
        await onSave([{ id: ids[0], ...(hepb ? { code: "hepb", name: "Hepatitis B", dose: Number(number) || 1 } : { name: name.trim(), ...(number.trim() ? { dose: Number(number) } : {}) }), ...shared, ...vials[0] }]);
      }
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Could not save");
      setBusy(false);
    }
  };

  const label = (d: { name: string; dose: number | null }) => (d.dose ? `${d.name}, dose ${d.dose}` : d.name);
  return (
    <Modal
      title={was ? `Change: ${label(was)}` : doses.length === 1 ? label(doses[0]) : many ? "Record vaccines given" : "Record another vaccine"}
      onClose={onClose}
      dismissable={false}
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="vc-dose" className="btn" disabled={busy}>
            {busy ? "Saving…" : many ? `Record ${doses.length} doses` : "Save"}
          </button>
        </>
      }
    >
      <form id="vc-dose" className="pt-form" onSubmit={(e) => void submit(e)}>
        {"other" in asked && (
          <>
            <label className="field">
              <span>Vaccine *</span>
              <input autoFocus list={listId} value={name} maxLength={120} autoComplete="off" placeholder="Influenza" onChange={(e) => setName(e.target.value)} />
              <datalist id={listId}>
                {["Hepatitis B", ...OTHERS].map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </label>
            <label className="field">
              <span>Dose number</span>
              <input inputMode="numeric" value={number} autoComplete="off" placeholder="1" onChange={(e) => setNumber(e.target.value)} />
            </label>
          </>
        )}
        <label className="field">
          <span>Given on</span>
          <input type="date" value={unknown ? "" : givenOn} max={today} disabled={unknown} required={!unknown} onChange={(e) => setGivenOn(e.target.value)} />
        </label>
        <label className="vc-check">
          <input type="checkbox" checked={unknown} onChange={(e) => setUnknown(e.target.checked)} /> Given, date not known
        </label>
        {early && (
          <p className="vc-note is-wide" role="status">
            MR before 9 months is kept as an early, extra dose. Dose 1 stays due at 9 months.
          </p>
        )}
        {ids.map((id, i) => {
          const set = (part: Partial<(typeof vials)[number]>) => setVials(vials.map((v, k) => (k === i ? { ...v, ...part } : v)));
          const of = many ? ` of ${label(doses[i])}` : "";
          return (
            <div key={id} className="is-wide vc-vial">
              {many && <strong>{label(doses[i])}</strong>}
              <label className="field">
                <span>Brand</span>
                <input value={vials[i].brand} maxLength={120} autoComplete="off" aria-label={`Brand${of}`} onChange={(e) => set({ brand: e.target.value })} />
              </label>
              <label className="field">
                <span>Batch number</span>
                <input value={vials[i].batchNo} maxLength={60} autoComplete="off" aria-label={`Batch number${of}`} onChange={(e) => set({ batchNo: e.target.value })} />
              </label>
            </div>
          );
        })}
        <label className="field">
          <span>Given at</span>
          <input value={place} maxLength={120} autoComplete="off" placeholder="This chamber, EPI centre…" onChange={(e) => setPlace(e.target.value)} />
        </label>
        {!many && (
          <label className="field">
            <span>Next dose on (only to set it yourself)</span>
            <input type="date" value={nextOn} min={unknown ? undefined : add(givenOn || today, { days: 1 })} onChange={(e) => setNextOn(e.target.value)} />
          </label>
        )}
        <label className="field is-wide">
          <span>Note</span>
          <input value={note} maxLength={500} autoComplete="off" placeholder="Any reaction, or which arm" onChange={(e) => setNote(e.target.value)} />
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
