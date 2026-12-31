import { useEffect, useMemo, useRef, useState } from "react";
import { drawSlip, getPrinter, printSlip, readyPrinter, slipText, type Paper } from "../../../shared/pos-printer.mjs";
import { receiptLines, type ReceiptDesign, type ReceiptField, type Visit } from "../../../shared/receipt.mjs";
import { request } from "../api/client";
import { clinicToday } from "../appointments/days";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { logoFrom } from "./logo";
import { PrinterSetup } from "./PrinterSetup";

const FIELDS: Record<ReceiptField, string> = {
  chamberName: "Chamber name",
  address: "Chamber address",
  chamberPhone: "Chamber phone",
  serial: "Serial number",
  age: "Age and sex",
  phone: "Patient's mobile",
  doctor: "Doctor's name",
  bmdc: "BMDC number",
  cash: "Cash received and change",
  collectedBy: "Received by",
  time: "Time of payment",
};
const SIZES = { s: "Small", m: "Medium", l: "Wide" } as const;
const why = (e: unknown, or: string) => (e instanceof Error ? e.message : or);

/** Logo, wording and fields of the doctor's money receipts in one chamber, beside the receipt as it will print. */
export function ReceiptDesigner({ chamberId }: { chamberId: string }) {
  const { session } = useAuth();
  const { toast } = useToast();
  const doctorId = session?.doctor?.id ?? "";
  const chambers = session?.chambers ?? [];
  const chamber = chambers.find((c) => c.id === chamberId);
  const [saved, setSaved] = useState<ReceiptDesign | null>(null);
  const [design, setDesign] = useState<ReceiptDesign>({});
  const [error, setError] = useState("");
  const [everywhere, setEverywhere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paper, setPaper] = useState<Paper>(() => getPrinter().paper);
  const [picture, setPicture] = useState("");
  const file = useRef<HTMLInputElement>(null);

  // Not the copy kept for printing: an old one must not be edited and saved over the real one.
  const load = () => {
    setError("");
    request<ReceiptDesign>(`/receipt-design?chamberId=${chamberId}&doctorId=${doctorId}`).then(
      (d) => {
        setSaved(d);
        setDesign(d);
      },
      (e) => setError(why(e, "Could not load the receipt design")),
    );
  };
  useEffect(load, [chamberId, doctorId]);

  const lines = useMemo(() => {
    const today = clinicToday();
    const sample: Visit = {
      chamber: { name: chamber?.name ?? "", address: chamber?.address, phone: chamber?.phone },
      doctor: { fullName: session?.doctor?.name ?? "", bmdcNumber: session?.doctor?.bmdc },
      patient: { name: "Sample Patient", ageYears: 35, sex: "female", phone: "01XXXXXXXXX" },
      serial: 7,
      visitDate: today,
      feeBdt: 800,
      receipt: { invoiceNo: "SAMPLE", status: "ISSUED", feeBdt: 800, tenderedBdt: 1000, changeBdt: 200, paidAt: `${today}T12:00:00Z`, collectedBy: { fullName: session?.doctor?.name ?? "" } },
    };
    return receiptLines(sample, design);
  }, [design, chamber, session]);

  useEffect(() => {
    let live = true;
    drawSlip(lines, paper)
      .then((c) => live && setPicture(c.toDataURL()))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lines, paper]);

  if (!saved) {
    return (
      <section className="accounts-card">
        {error ? (
          <p className="prn-err" role="alert">
            {error}{" "}
            <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
              Try again
            </button>
          </p>
        ) : (
          <p className="muted">Loading…</p>
        )}
      </section>
    );
  }

  const change = (c: Partial<ReceiptDesign>) => setDesign((d) => ({ ...d, ...c }));
  const hidden = (f: ReceiptField) => !!design.hide?.includes(f) && !(f === "chamberName" && !design.logo);
  const dirty = JSON.stringify(design) !== JSON.stringify(saved);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      change({ logo: await logoFrom(f), logoSize: design.logoSize ?? "m" });
    } catch (e) {
      toast(why(e, "Could not read this picture"), "err");
    }
    if (file.current) file.current.value = "";
  };

  const save = async () => {
    setBusy(true);
    try {
      const chamberIds = everywhere ? chambers.map((c) => c.id) : [chamberId];
      const next = await request<ReceiptDesign>("/receipt-design", { method: "PUT", body: JSON.stringify({ chamberIds, design }) });
      setSaved(next);
      setDesign(next);
      toast(chamberIds.length > 1 ? `Receipt design saved for ${chamberIds.length} chambers` : "Receipt design saved", "ok");
    } catch (e) {
      toast(why(e, "Could not save the receipt design"), "err");
    }
    setBusy(false);
  };

  const test = async () => {
    setBusy(true);
    try {
      await readyPrinter();
      await printSlip([{ text: "TEST PRINT", bold: true, box: true }, ...lines], "Test receipt");
    } catch (e) {
      toast(why(e, "Could not print"), "err");
    }
    setBusy(false);
  };

  return (
    <section className="accounts-card">
      <h2>Receipt design</h2>
      <p className="accounts-card-lead">Money receipt settings for {chamber?.name ?? "this chamber"}. Your assistant prints with the same design.</p>
      <div className="rd">
        <div className="rd-form">
          <div className="rd-field">
            <span>Logo</span>
            <div className="rd-line">
              {design.logo && <img className="rd-logo" src={design.logo} alt="Your logo" />}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => file.current?.click()}>
                {design.logo ? "Change logo" : "Add a logo"}
              </button>
              {design.logo && (
                <>
                  <select aria-label="Logo size" value={design.logoSize ?? "m"} onChange={(e) => change({ logoSize: e.target.value as ReceiptDesign["logoSize"] })}>
                    {Object.entries(SIZES).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => change({ logo: undefined, logoSize: undefined })}>
                    Remove
                  </button>
                </>
              )}
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0])} />
            </div>
            <small className="muted">Receipt printers print black only. A simple dark logo looks best.</small>
          </div>
          <label className="rd-field">
            <span>Title</span>
            <input maxLength={60} placeholder="MONEY RECEIPT" value={design.title ?? ""} onChange={(e) => change({ title: e.target.value || undefined })} />
          </label>
          <label className="rd-field">
            <span>Header, under the chamber's name</span>
            <textarea rows={3} maxLength={300} placeholder="For example: visiting hours or a second phone number" value={design.header ?? ""} onChange={(e) => change({ header: e.target.value || undefined })} />
          </label>
          <label className="rd-field">
            <span>Footer</span>
            <textarea rows={3} maxLength={300} placeholder="Thank you. Please keep this receipt." value={design.footer ?? ""} onChange={(e) => change({ footer: e.target.value || undefined })} />
          </label>
          <fieldset className="rd-show">
            <legend>Show on the receipt</legend>
            {(Object.keys(FIELDS) as ReceiptField[]).map((f) => (
              <label key={f} title={f === "chamberName" && !design.logo ? "Add a logo to leave the name out" : undefined}>
                <input
                  type="checkbox"
                  checked={!hidden(f)}
                  disabled={f === "chamberName" && !design.logo}
                  onChange={(e) => change({ hide: e.target.checked ? design.hide?.filter((x) => x !== f) : [...(design.hide ?? []), f] })}
                />
                {FIELDS[f]}
              </label>
            ))}
          </fieldset>
          <p className="muted">Receipt number, date, patient, amount and “Paid” always print.</p>
          {chambers.length > 1 && (
            <label className="rd-line">
              <input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} />
              Save for all my {chambers.length} chambers
            </label>
          )}
          <div className="rd-line">
            <button type="button" className="btn" disabled={busy || (!dirty && !everywhere)} onClick={() => void save()}>
              Save
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void test()}>
              Print a test
            </button>
            {dirty && (
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDesign(saved)}>
                Undo changes
              </button>
            )}
          </div>
          <PrinterSetup onChange={(s) => setPaper(s.paper)} />
        </div>
        <figure className="rd-preview">
          {picture && <img className={paper === "58" ? "is-58" : ""} src={picture} alt={`Sample receipt. ${slipText(lines)}`} />}
          <figcaption>A sample, as it prints</figcaption>
        </figure>
      </div>
    </section>
  );
}
