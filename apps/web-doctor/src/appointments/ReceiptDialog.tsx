import { useEffect, useMemo, useState, type FormEvent } from "react";
import { drawSlip, getPrinter, printSlip, readyPrinter, slipText } from "../../../shared/pos-printer.mjs";
import { receiptLines, type ReceiptDesign } from "../../../shared/receipt.mjs";
import { collectFee, getDesk, getReceipt, type DeskQueueRow, type VisitFeeReceipt } from "../accounts/api";
import { PrinterSetup } from "../accounts/PrinterSetup";
import { receiptDesign } from "../accounts/printReceipt";
import type { Appointment } from "../api/types";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { QueueDialog } from "../queue/QueueDialog";
import { clinicToday, clock } from "./days";

const reason = (e: unknown, or: string) => (e instanceof Error ? e.message : or);

/**
 * The money receipt of an appointment. Paid: shown and printed again. Not paid:
 * the fee is taken here, then the receipt prints; who may not take it, or before
 * the day, prints a slip that says it is not paid.
 */
export function ReceiptDialog({ visit: a, chamberId, onClose, onPaid }: { visit: Appointment; chamberId: string; onClose: () => void; onPaid: () => void }) {
  const { toast } = useToast();
  const { session } = useAuth();
  const at = a.queue?.chamberId ?? a.chamberId ?? chamberId;
  const chamber = session?.chambers.find((c) => c.id === at);
  const [receipt, setReceipt] = useState<VisitFeeReceipt | null>(null);
  const [design, setDesign] = useState<ReceiptDesign | null>(null);
  const [row, setRow] = useState<DeskQueueRow | null>(null);
  /** Why the fee cannot be taken here; null = it can, undefined = still loading. */
  const [blocked, setBlocked] = useState<string | null | undefined>(undefined);
  const [fee, setFee] = useState("");
  const [cash, setCash] = useState("");
  const [paper, setPaper] = useState(() => getPrinter().paper);
  const [picture, setPicture] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        if (a.receipt) {
          const r = await getReceipt(a.receipt.id);
          if (live) setReceipt(r);
        } else if (a.queue) {
          const desk = await getDesk(a.queue.chamberId, a.date);
          if (!live) return;
          const mine = desk.queue.find((q) => q.queueItemId === a.queue?.id);
          const paid = mine?.receiptId ? desk.receipts.find((r) => r.id === mine.receiptId) : undefined;
          if (paid) return setReceipt(paid);
          setRow(mine ?? null);
          setFee(String(mine?.feeBdt ?? 0));
          setCash(String(mine?.feeBdt ?? 0));
          setBlocked(
            !mine || mine.status === "skipped"
              ? "This visit was missed, so no fee can be taken."
              : a.date > clinicToday()
                ? "The fee is taken on the day of the visit."
                : desk.dayClosed
                  ? "The accounts of this day are closed."
                  : desk.canCollect
                    ? null
                    : desk.manager === "ASSISTANT"
                      ? "The assistant takes visit fees in this chamber."
                      : "The doctor takes visit fees in this chamber.",
          );
        } else setBlocked("This appointment has no serial yet, so no fee can be taken.");
      } catch (e) {
        if (live) setBlocked(reason(e, "Could not load the visit fee"));
      }
    })();
    return () => {
      live = false;
    };
  }, [a]);

  useEffect(() => {
    let live = true;
    void receiptDesign(at, a.doctor.id).then((d) => live && setDesign(d));
    return () => {
      live = false;
    };
  }, [at, a.doctor.id]);

  const ready = !!design && (!!receipt || blocked !== undefined);
  const lines = useMemo(() => {
    if (!ready) return null;
    const booked = a.feeBdt != null ? Math.max(0, a.feeBdt - a.discountBdt) : null;
    const due = row?.feeBdt ?? booked;
    // The queue's fee wins; the booked one is shown with its discount when they agree.
    const whole = due === booked || receipt ? { feeBdt: a.feeBdt, discountBdt: a.discountBdt } : { feeBdt: due };
    return receiptLines({
      chamber: receipt?.chamber ?? { name: chamber?.name ?? "", address: chamber?.address, phone: chamber?.phone },
      doctor: receipt?.doctor ?? { fullName: a.doctor.fullName, bmdcNumber: session?.doctor.id === a.doctor.id ? session.doctor.bmdc : null },
      patient: a.patient,
      serial: receipt?.serial ?? a.queue?.serial,
      visitDate: a.date,
      time: a.time ? clock(a.time) : null,
      ...whole,
      receipt,
    }, design ?? {});
  }, [ready, design, receipt, row, a, chamber, session]);

  // The preview is the picture a receipt printer gets.
  useEffect(() => {
    if (!lines) return;
    let live = true;
    drawSlip(lines, paper)
      .then((c) => live && setPicture(c.toDataURL()))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lines, paper]);

  const print = async () => {
    if (!lines || busy) return;
    setBusy(true);
    setError("");
    try {
      await printSlip(lines, receipt?.invoiceNo ?? "Visit fee slip");
    } catch (e) {
      setError(reason(e, "Could not print"));
    }
    setBusy(false);
  };

  const feeBdt = Number(fee || 0);
  const tenderedBdt = Number(cash || 0);

  const collect = async (e: FormEvent) => {
    e.preventDefault();
    if (!row || busy) return;
    if (!fee) return setError("Enter the visit fee.");
    if (tenderedBdt < feeBdt) return setError("The cash received is less than the fee.");
    setBusy(true);
    setError("");
    await readyPrinter();
    let paid: VisitFeeReceipt;
    try {
      paid = await collectFee({ chamberId: at, queueItemId: row.queueItemId, feeBdt, tenderedBdt });
    } catch (ex) {
      setError(reason(ex, "Could not save the payment"));
      setBusy(false);
      return;
    }
    setReceipt(paid);
    onPaid();
    toast(`Receipt ${paid.invoiceNo} saved`, "ok");
    try {
      const { chamber: c, doctor, serial } = paid;
      await printSlip(receiptLines({ chamber: c, doctor, patient: a.patient, serial, visitDate: a.date, time: a.time ? clock(a.time) : null, feeBdt: a.feeBdt, discountBdt: a.discountBdt, receipt: paid }, design ?? {}), paid.invoiceNo);
    } catch (ex) {
      setError(`The payment is saved, but the receipt did not print. ${reason(ex, "")}`);
    }
    setBusy(false);
  };

  const taking = !receipt && blocked === null;
  const digits = (set: (v: string) => void) => (e: { target: { value: string } }) => set(e.target.value.replace(/[^0-9]/g, "").slice(0, 7));
  return (
    <QueueDialog title={receipt ? "Money receipt" : "Visit fee"} onClose={onClose}>
      <form className="qd-form" onSubmit={collect}>
        {!ready && <p className="q-muted">Loading…</p>}
        {ready && picture && (
          <div className="rc-paper" tabIndex={0} aria-label="Receipt preview">
            <img className={paper === "58" ? "is-58" : ""} src={picture} alt={slipText(lines ?? [])} />
          </div>
        )}
        {taking && (
          <>
            <div className="qd-two">
              <label>
                Visit fee (Tk)
                <input className="q-input" inputMode="numeric" value={fee} onChange={digits(setFee)} />
              </label>
              <label>
                Cash received (Tk)
                <input className="q-input" inputMode="numeric" autoFocus value={cash} onChange={digits(setCash)} onFocus={(e) => e.target.select()} />
              </label>
            </div>
            <p className="q-muted">Change to give back: {tenderedBdt >= feeBdt ? `${tenderedBdt - feeBdt} Tk` : "–"}</p>
          </>
        )}
        {!receipt && blocked && <p className="q-muted">{blocked}</p>}
        {ready && <PrinterSetup onChange={(s) => setPaper(s.paper)} />}
        {error && (
          <p className="q-error" role="alert">
            {error}
          </p>
        )}
        <div className="qd-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <span className="q-tools">
            {ready && (receipt || !a.receipt) && (
              <button type="button" className={receipt ? "btn" : "btn btn-secondary"} disabled={busy} onClick={() => void print()}>
                {receipt ? (busy ? "Printing…" : "Print receipt") : "Print unpaid slip"}
              </button>
            )}
            {taking && (
              <button type="submit" className="btn" disabled={busy}>
                {busy ? "Saving…" : "Take fee and print"}
              </button>
            )}
          </span>
        </div>
      </form>
    </QueueDialog>
  );
}
