import { useState, type FormEvent } from "react";
import { clinicToday } from "../../appointments/days";
import { Modal } from "../../editor/visit/Modal";
import type { Method, Payment, PaymentInput, Summary } from "./api";
import { METHODS, readTaka, taka } from "./dental";

/** Takes a payment, all or part of what is owed, or gives money back. */
export function PaymentDialog({ kind, summary, chambers, chamberId, onSave, onClose }: {
  kind: Payment["kind"];
  summary: Summary;
  chambers: Array<{ id: string; name: string }>;
  chamberId: string;
  onSave: (p: PaymentInput, print: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const refund = kind === "refund";
  const today = clinicToday();
  // One id for this dialog: a second click or a retry cannot take the money twice.
  const [id] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [paidOn, setPaidOn] = useState(today);
  const [chamber, setChamber] = useState(chamberId);
  const [note, setNote] = useState("");
  const [print, setPrint] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const n = readTaka(amount);
  const after = n == null ? null : summary.balanceBdt + (refund ? n : -n);
  const quick = refund
    ? [["All that was paid", summary.paidBdt], ...(summary.balanceBdt < 0 ? [["Paid in advance", -summary.balanceBdt]] : [])]
    : [["For work done", summary.dueNowBdt], ["All that is left", summary.balanceBdt]];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!n) return setError("Write the amount in whole taka");
    if (refund && n > summary.paidBdt) return setError(`Only ${taka(summary.paidBdt)} was paid`);
    setBusy(true);
    setError("");
    try {
      await onSave({ id, kind, amountBdt: n, method, paidOn, ...(chamber ? { chamberId: chamber } : {}), note: note.trim() }, print);
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Could not save this payment");
      setBusy(false);
    }
  };

  return (
    <Modal
      title={refund ? "Give money back" : "Take payment"}
      onClose={onClose}
      dismissable={!busy && !amount}
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="dn-pay" className="btn" disabled={busy}>
            {busy ? "Saving…" : refund ? "Give back" : "Take payment"}
          </button>
        </>
      }
    >
      <form id="dn-pay" className="pt-form" onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>Amount (Tk) *</span>
          <input autoFocus inputMode="numeric" value={amount} autoComplete="off" onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="field">
          <span>By</span>
          <select value={method} onChange={(e) => setMethod(e.target.value as Method)}>
            {(Object.keys(METHODS) as Method[]).map((m) => (
              <option key={m} value={m}>
                {METHODS[m]}
              </option>
            ))}
          </select>
        </label>
        <div className="is-wide dn-quick">
          {(quick as Array<[string, number]>)
            .filter(([, v], i, all) => v > 0 && all.findIndex(([, x]) => x === v) === i)
            .map(([label, v]) => (
              <button key={label} type="button" className="btn btn-secondary btn-sm" onClick={() => setAmount(String(v))}>
                {label}: {taka(v)}
              </button>
            ))}
        </div>
        {after != null && n! > 0 && (
          <p className={`is-wide${after < 0 && !refund ? " dn-warn" : ""}`} role="status">
            {after < 0 ? `More than is owed: ${taka(-after)} will be kept as paid in advance.` : `Left to pay after this: ${taka(after)}`}
          </p>
        )}
        <label className="field">
          <span>Date</span>
          <input type="date" value={paidOn} max={today} required onChange={(e) => setPaidOn(e.target.value)} />
        </label>
        <label className="field">
          <span>Chamber</span>
          <select value={chamber} onChange={(e) => setChamber(e.target.value)}>
            <option value="">Not set</option>
            {chambers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field is-wide">
          <span>Note</span>
          <input value={note} maxLength={300} autoComplete="off" placeholder={refund ? "Why it is given back" : "bKash number, instalment…"} onChange={(e) => setNote(e.target.value)} />
        </label>
        <label className="is-wide dn-check">
          <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> Print the receipt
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
