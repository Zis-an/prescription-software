import { useMemo, useState, type FormEvent } from "react";
import { printHtml } from "../../../../shared/pos-printer.mjs";
import type { Patient } from "../../api/types";
import { clinicToday } from "../../appointments/days";
import { Modal } from "../../editor/visit/Modal";
import { useAuth } from "../../lib/auth";
import { getOrgPublicCached } from "../../lib/orgControls";
import { patientFacts } from "../../editor/visit/pastVisit";
import { patientCode } from "../patientCode";
import { copiesIn, FIELDS, LABEL_CSS, labelHtml, MAX_COPIES, readSetup, SIZES, sizeOf, stickerPage, type Field, type Person, type Setup, type SizeId } from "./sticker";
import "./sticker.css";

const REMEMBER = "patient-sticker";

/** Barcode stickers for a file, a sample tube or a card. The size and fields are remembered on this device. */
export function StickerDialog({ patient, onClose }: { patient: Patient; onClose: () => void }) {
  const { session } = useAuth();
  const [setup, setSetup] = useState<Setup>(() => {
    try {
      return readSetup(localStorage.getItem(REMEMBER));
    } catch {
      return readSetup(null);
    }
  });
  const [copies, setCopies] = useState("1");
  const [from, setFrom] = useState("1");
  const [error, setError] = useState("");

  const chambers = session?.chambers ?? [];
  const person: Person = {
    name: patient.name,
    code: patientCode(patient.patientNo),
    // Without the weight: it changes, the sticker stays.
    facts: patientFacts({ ...patient, weightKg: undefined }),
    phone: patient.phone ?? "",
    blood: patient.bloodGroup ?? "",
    chamber: (chambers.find((c) => c.id === patient.chamberId) ?? chambers.find((c) => c.id === session?.activeChamberId) ?? chambers[0])?.name ?? "",
    date: clinicToday().split("-").reverse().join("/"),
  };
  const size = sizeOf(setup.size);
  const preview = useMemo(() => labelHtml(person, setup), [setup, patient]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoom = Math.min(2, 100 / size.w);

  const change = (c: Partial<Setup>) => {
    const next = { ...setup, ...c };
    setSetup(next);
    try {
      localStorage.setItem(REMEMBER, JSON.stringify(next));
    } catch {
      // Used now, only not remembered.
    }
  };

  const print = async (e: FormEvent) => {
    e.preventDefault();
    if (!getOrgPublicCached().features.print) return setError("Printing is locked by the administrator");
    setError("");
    try {
      await printHtml(stickerPage(person, setup, copiesIn(copies), copiesIn(from)));
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Could not print");
    }
  };

  return (
    <Modal
      title="Patient sticker"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button type="submit" form="stk-form" className="btn">
            Print {copiesIn(copies) > 1 ? `${copiesIn(copies)} stickers` : "sticker"}
          </button>
        </>
      }
    >
      <form id="stk-form" className="stk-form" onSubmit={print}>
        <style>{LABEL_CSS}</style>
        <div className="stk-preview" role="img" aria-label={`Sticker of ${patient.name}`} style={{ height: `${size.h * zoom + 8}mm` }}>
          <div style={{ width: `${size.w}mm`, height: `${size.h}mm`, transform: `scale(${zoom})` }} dangerouslySetInnerHTML={{ __html: preview }} />
        </div>
        {!person.code && <p className="pt-muted">This patient was registered offline and has no ID yet, so the sticker has no barcode.</p>}
        <div className="stk-row">
          <label>
            Label size
            <select className="pt-select" value={setup.size} onChange={(e) => change({ size: e.target.value as SizeId })}>
              {Object.entries(SIZES).map(([id, s]) => (
                <option key={id} value={id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Copies
            <input className="pt-select" type="number" min={1} max={MAX_COPIES} value={copies} onChange={(e) => setCopies(e.target.value)} />
          </label>
          {size.sheet && (
            <label title="For a sheet that is partly used">
              Start at label
              <input className="pt-select" type="number" min={1} max={size.sheet.cols * size.sheet.rows} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
          )}
        </div>
        <fieldset className="stk-show">
          <legend>Also show</legend>
          {(Object.keys(FIELDS) as Field[]).map((f) => (
            <label key={f}>
              <input type="checkbox" checked={setup.show.includes(f)} onChange={(e) => change({ show: e.target.checked ? [...setup.show, f] : setup.show.filter((x) => x !== f) })} />
              {FIELDS[f]}
              {!person[f] && <small className="pt-muted"> (not recorded)</small>}
            </label>
          ))}
        </fieldset>
        <p className="pt-muted">In the print window, choose your label printer, scale 100% and no margins.</p>
        {error && (
          <p className="pt-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
