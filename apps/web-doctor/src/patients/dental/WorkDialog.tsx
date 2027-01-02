import { useId, useState, type FormEvent } from "react";
import type { SpecialtySheet } from "../../editor/content";
import { DentitionChips, Odontogram, type Dentition } from "../../editor/sections/specialties/dentistry/Odontogram";
import { toggleTooth } from "../../editor/sections/specialties/dentistry/teeth";
import { Modal } from "../../editor/visit/Modal";
import type { Usual, Work, WorkInput, WorkStatus } from "./api";
import { readTaka, STATUS, taka, teethText, usualPrice, workNames } from "./dental";

export type Start = Partial<Work> & { name: string };

/** Adds or changes one piece of dental work: what, on which teeth, for how much. */
export function WorkDialog({ start, usual, sheet, dentition, onSave, onClose }: {
  start: Start;
  usual: Usual[];
  /** What the last prescription charted, drawn on the teeth. */
  sheet: SpecialtySheet;
  dentition: Dentition;
  /** `newId` is the same for every try of this dialog; `again` when an earlier try failed. */
  onSave: (w: WorkInput, newId: string, again: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const listId = useId();
  // One id for this dialog: a retry after a lost answer cannot add the work twice.
  const [newId] = useState(() => crypto.randomUUID());
  const [tried, setTried] = useState(false);
  /** The price filled in from earlier work, to replace while the name is typed. */
  const [filled, setFilled] = useState(() => (start.id ? "" : String(usualPrice(usual, start.name) ?? "")));
  const [set, setSet] = useState<Dentition>(dentition);
  const [name, setName] = useState(start.name);
  const [teeth, setTeeth] = useState<string[]>(start.teeth ?? []);
  const [price, setPrice] = useState(start.id ? String(start.priceBdt ?? 0) : String(usualPrice(usual, start.name) ?? ""));
  // A saved price is for the whole work; a new one is asked for a tooth when teeth are chosen.
  const [each, setEach] = useState(!start.id);
  const [discount, setDiscount] = useState(start.discountBdt ? String(start.discountBdt) : "");
  const [status, setStatus] = useState<WorkStatus>(start.status ?? "planned");
  const [note, setNote] = useState(start.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const times = each && teeth.length > 1 ? teeth.length : 1;
  const priceBdt = (price.trim() ? readTaka(price) ?? NaN : 0) * times;
  const discountBdt = discount.trim() ? readTaka(discount) ?? NaN : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Write what the work is");
    if (Number.isNaN(priceBdt) || Number.isNaN(discountBdt)) return setError("Price and discount must be whole taka, without decimals");
    if (discountBdt > priceBdt) return setError("The discount is more than the price");
    setBusy(true);
    setError("");
    try {
      await onSave({ name: name.trim(), teeth, priceBdt, discountBdt, status, note: note.trim() }, newId, tried);
    } catch (ex) {
      setTried(true);
      setError(ex instanceof Error ? ex.message : "Could not save this work");
      setBusy(false);
    }
  };

  return (
    <Modal
      title={start.id ? "Change dental work" : "Add dental work"}
      wide
      onClose={onClose}
      dismissable={false}
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="dn-work" className="btn" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <form id="dn-work" className="pt-form" onSubmit={(e) => void submit(e)}>
        <label className="field is-wide">
          <span>Work *</span>
          <input
            autoFocus
            list={listId}
            value={name}
            maxLength={160}
            autoComplete="off"
            placeholder="Root canal treatment"
            onChange={(e) => {
              setName(e.target.value);
              // The price used last time, unless one was typed.
              const last = usualPrice(usual, e.target.value);
              if (!start.id && last && (!price || price === filled)) {
                setPrice(String(last));
                setFilled(String(last));
              }
            }}
          />
          <datalist id={listId}>
            {workNames(usual).map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <div className="is-wide dn-teeth">
          <DentitionChips value={set} onChange={setSet} />
          <Odontogram set={set} sheet={sheet} selected={teeth} onToggle={(t) => setTeeth(toggleTooth(teeth, t) ?? [])} />
          <p>
            {teeth.length ? `Teeth: ${teethText(teeth)}` : "Click the teeth, or none for work on the whole mouth."}{" "}
            {teeth.length > 0 && (
              <button type="button" className="pt-link" onClick={() => setTeeth([])}>
                Clear
              </button>
            )}
          </p>
        </div>
        <label className="field">
          <span>{times > 1 ? "Price for one tooth (Tk)" : "Price (Tk)"}</span>
          <input inputMode="numeric" value={price} autoComplete="off" onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="field">
          <span>Discount (Tk)</span>
          <input inputMode="numeric" value={discount} autoComplete="off" onChange={(e) => setDiscount(e.target.value)} />
        </label>
        {teeth.length > 1 && (
          <label className="is-wide dn-check">
            <input type="checkbox" checked={each} onChange={(e) => setEach(e.target.checked)} /> The price is for each tooth
          </label>
        )}
        {(times > 1 || discountBdt > 0) && priceBdt - discountBdt >= 0 && (
          <p className="is-wide">
            To pay for this work: <strong>{taka(priceBdt - discountBdt)}</strong>
          </p>
        )}
        <label className="field">
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as WorkStatus)}>
            {(Object.keys(STATUS) as WorkStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Note</span>
          <input value={note} maxLength={500} autoComplete="off" onChange={(e) => setNote(e.target.value)} />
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
