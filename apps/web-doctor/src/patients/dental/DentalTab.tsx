import { useCallback, useEffect, useMemo, useState } from "react";
import { printSlip } from "../../../../shared/pos-printer.mjs";
import { receiptDesign } from "../../accounts/printReceipt";
import type { PatientChart } from "../../api/client";
import { clinicToday } from "../../appointments/days";
import { dentitionFor } from "../../editor/sections/specialties/dentistry/Odontogram";
import { contentAsWritten, patientFacts, shortDate } from "../../editor/visit/pastVisit";
import { useAuth } from "../../lib/auth";
import { useDialog } from "../../lib/dialog";
import { getOrgPublicCached } from "../../lib/orgControls";
import { useToast } from "../../lib/toast";
import { patientCode } from "../patientCode";
import { addPayment, addWork, changeWork, deleteWork, getDental, usualWork, voidPayment, type Dental, type Payment, type Usual, type Work, type WorkStatus } from "./api";
import { estimateSlip, METHODS, notListed, paymentSlip, STATUS, taka, teethText, type Heading } from "./dental";
import { PaymentDialog } from "./PaymentDialog";
import { WorkDialog, type Start } from "./WorkDialog";
import "./dental.css";

const why = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Dental work & dues: what is planned and done on which teeth, its price, and the payments in parts. */
export function DentalTab({ chart, doctorId, onCount }: { chart: PatientChart; doctorId: string; onCount: (n: number) => void }) {
  const { session } = useAuth();
  const { confirm, prompt } = useDialog();
  const { toast } = useToast();
  const p = chart.patient;
  const chambers = session?.chambers ?? [];
  const [data, setData] = useState<Dental | null>(null);
  const [usual, setUsual] = useState<Usual[]>([]);
  const [error, setError] = useState("");
  const [work, setWork] = useState<Start | null>(null);
  const [paying, setPaying] = useState<Payment["kind"] | null>(null);
  const [busy, setBusy] = useState("");
  const money = getOrgPublicCached().features.visitFees !== false;

  const show = useCallback(
    (d: Dental) => {
      setData(d);
      onCount(d.work.filter((w) => w.status !== "cancelled").length);
    },
    [onCount],
  );
  const load = useCallback(() => {
    setError("");
    getDental(p.id).then(show, (e) => setError(why(e, "Could not load the dental work")));
    usualWork().then(setUsual, () => {}); // Only fills in names and prices.
  }, [p.id, show]);
  useEffect(load, [load]);

  // The last tooth chart and the treatment plans this doctor wrote for the patient.
  const { sheet, plans } = useMemo(() => {
    const mine = chart.prescriptions.filter((r) => r.doctor.id === doctorId).map(contentAsWritten);
    return {
      sheet: mine.find((c) => c.specialty?.["dental-chart"])?.specialty?.["dental-chart"] ?? {},
      plans: mine.slice(0, 5).flatMap((c) => c.plan.filter((x) => x.teeth?.length)),
    };
  }, [chart, doctorId]);

  const act = async (key: string, run: () => Promise<Dental>, failed: string) => {
    setBusy(key);
    try {
      show(await run());
    } catch (e) {
      toast(why(e, failed), "err");
    } finally {
      setBusy("");
    }
  };

  if (error)
    return (
      <p className="pt-pane pt-error" role="alert">
        {error}{" "}
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
          Try again
        </button>
      </p>
    );
  if (!data) return <p className="pt-pane pt-muted">Loading…</p>;

  const s = data.summary;
  const offered = notListed(plans, data.work);
  const heading: Heading = {
    chamber: chambers.find((c) => c.id === p.chamberId) ?? chambers[0] ?? { name: session?.doctor?.name ?? "" },
    patient: { name: p.name, phone: p.phone, code: patientCode(p.patientNo), facts: patientFacts(p) },
    doctor: { fullName: session?.doctor?.name ?? "", bmdc: session?.doctor?.bmdc },
  };
  /** With the receipt design of the chamber the paper is from. */
  const print = (slip: (h: Heading) => Parameters<typeof printSlip>[0], title: string, from?: string | null) =>
    void (async () => {
      const at = from ?? chambers.find((c) => c.id === p.chamberId)?.id ?? chambers[0]?.id;
      await printSlip(slip({ ...heading, design: at ? await receiptDesign(at, doctorId) : undefined }), title);
    })().catch((e) => toast(why(e, "Could not print"), "err"));

  const remove = async (w: Work) => {
    if (await confirm(`Delete “${w.name}”? It was only planned, so nothing else changes.`, { title: "Delete dental work", confirmText: "Delete", danger: true, focusCancel: true })) await act(w.id, () => deleteWork(w.id), "Could not delete this work");
  };
  const cancelPayment = async (x: Payment) => {
    const reason = await prompt(`Why is receipt ${x.receiptNo} (${taka(x.amountBdt)}) void? It stays in the list, crossed out.`, { title: "Void receipt", confirmText: "Void" });
    if (reason?.trim()) await act(x.id, () => voidPayment(x.id, reason.trim()), "Could not void this receipt");
  };

  return (
    <div className="pt-pane dn">
      <dl className="dn-sums">
        <div>
          <dt>Estimate</dt>
          <dd>{taka(s.estimateBdt - s.discountBdt)}</dd>
          {s.discountBdt > 0 && <small>after {taka(s.discountBdt)} discount</small>}
        </div>
        <div>
          <dt>Paid</dt>
          <dd>{taka(s.paidBdt)}</dd>
        </div>
        <div className={s.balanceBdt > 0 ? "is-due" : ""}>
          <dt>{s.balanceBdt < 0 ? "Paid in advance" : "Left to pay"}</dt>
          <dd>{taka(Math.abs(s.balanceBdt))}</dd>
          {s.dueNowBdt > 0 && <small>{taka(s.dueNowBdt)} for work done</small>}
        </div>
      </dl>

      <div className="dn-bar">
        <button type="button" className="btn" onClick={() => setWork({ name: "" })}>
          + Add work
        </button>
        {money && (
          <button type="button" className="btn btn-secondary" onClick={() => setPaying("payment")}>
            Take payment
          </button>
        )}
        <button type="button" className="btn btn-secondary" disabled={!data.work.some((w) => w.status !== "cancelled")} onClick={() => print((h) => estimateSlip(data, h, clinicToday()), "Treatment estimate")}>
          Print estimate
        </button>
      </div>

      {offered.length > 0 && (
        <p className="dn-offer">
          <span className="pt-muted">From your treatment plan:</span>
          {offered.slice(0, 8).map((o) => (
            <button key={`${o.label}${o.teeth}`} type="button" className="btn btn-secondary btn-sm" onClick={() => setWork({ name: o.label, teeth: o.teeth, note: o.note ?? null })}>
              + {o.label} {teethText(o.teeth ?? [])}
            </button>
          ))}
        </p>
      )}

      {data.work.length === 0 ? (
        <p className="pt-empty">No dental work yet. Add what is planned, with its teeth and price; mark it done when it is.</p>
      ) : (
        <ul className="dn-list" aria-label="Dental work">
          {data.work.map((w) => (
            <li key={w.id} className={w.status === "cancelled" ? "is-off" : ""}>
              <span className="dn-main">
                <button type="button" className="pt-link" onClick={() => setWork(w)}>
                  {w.name}
                </button>
                <small>{[w.teeth.length && `Teeth ${teethText(w.teeth)}`, w.doneOn && `Done ${shortDate(`${w.doneOn}T00:00:00`)}`, w.note].filter(Boolean).join(" · ")}</small>
              </span>
              <span className="dn-money">
                {taka(w.priceBdt - w.discountBdt)}
                {w.discountBdt > 0 && <small>{taka(w.priceBdt)} less {taka(w.discountBdt)}</small>}
              </span>
              <select
                className={`dn-status is-${w.status}`}
                aria-label={`Status of ${w.name}`}
                value={w.status}
                disabled={busy === w.id}
                onChange={(e) => void act(w.id, () => changeWork(w.id, { status: e.target.value as WorkStatus }), "Could not change this work")}
              >
                {(Object.keys(STATUS) as WorkStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {STATUS[k]}
                  </option>
                ))}
              </select>
              {w.status === "planned" ? (
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy === w.id} aria-label={`Delete ${w.name}`} onClick={() => void remove(w)}>
                  Delete
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      )}

      {data.payments.length > 0 && (
        <section>
          <div className="dn-bar">
            <h2>Payments</h2>
            {money && s.paidBdt > 0 && (
              <button type="button" className="pt-link" onClick={() => setPaying("refund")}>
                Give money back
              </button>
            )}
          </div>
          <ul className="dn-list" aria-label="Payments">
            {data.payments.map((x) => (
              <li key={x.id} className={x.status === "VOID" ? "is-off" : ""}>
                <span className="dn-main">
                  {shortDate(`${x.paidOn}T00:00:00`)} · {x.kind === "refund" ? "Given back" : "Paid"} ({METHODS[x.method]})
                  <small>{[x.receiptNo, x.status === "VOID" && `Void: ${x.voidReason}`, x.note].filter(Boolean).join(" · ")}</small>
                </span>
                <span className="dn-money">
                  {x.kind === "refund" ? "−" : ""}
                  {taka(x.amountBdt)}
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => print((h) => paymentSlip(x, h), x.receiptNo, x.chamberId)}>
                  Print
                </button>
                {money && x.status === "ISSUED" ? (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy === x.id} onClick={() => void cancelPayment(x)}>
                    Void
                  </button>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {work && (
        <WorkDialog
          start={work}
          usual={usual}
          sheet={sheet}
          dentition={dentitionFor(p.ageYears)}
          onClose={() => setWork(null)}
          onSave={async (w, newId, again) => {
            if (work.id) show(await changeWork(work.id, w));
            else {
              const added = await addWork(p.id, newId, w);
              // An earlier try may have been saved: keep what the dialog says now.
              show(again ? await changeWork(newId, w) : added);
            }
            setWork(null);
            usualWork().then(setUsual, () => {});
          }}
        />
      )}
      {paying && (
        <PaymentDialog
          kind={paying}
          summary={s}
          chambers={chambers}
          chamberId={chambers.some((c) => c.id === p.chamberId) ? p.chamberId! : chambers.length === 1 ? chambers[0].id : ""}
          onClose={() => setPaying(null)}
          onSave={async (input, receipt) => {
            const next = await addPayment(p.id, input);
            show(next);
            setPaying(null);
            toast(`${taka(input.amountBdt)} ${input.kind === "refund" ? "given back" : "received"}`, "ok");
            const row = next.payments.find((x) => x.id === input.id);
            if (receipt && row) print((h) => paymentSlip(row, h), row.receiptNo, row.chamberId);
          }}
        />
      )}
    </div>
  );
}
