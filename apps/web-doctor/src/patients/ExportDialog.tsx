import { useState } from "react";
import { exportPatients } from "../api/client";
import { clinicToday } from "../appointments/days";
import { useToast } from "../lib/toast";
import { COLUMNS, FIRST_CHOICE, GROUPS, IDENTIFYING, toCsv, type ExportColumn } from "./exportFile";
import type { Finder } from "./finder";
import { Modal } from "../editor/visit/Modal";

const REMEMBER = "patient-export-columns";

/** The columns of last time, but never those that name the patient: these are asked for each time. */
function remembered(): ExportColumn[] {
  try {
    const was = JSON.parse(localStorage.getItem(REMEMBER) || "[]") as ExportColumn[];
    const kept = was.filter((c) => Object.hasOwn(COLUMNS, c) && !IDENTIFYING.includes(c));
    return kept.length ? kept : FIRST_CHOICE;
  } catch {
    return FIRST_CHOICE;
  }
}

/** Data export: the Patients list as it is filtered now, with the columns the doctor chooses. */
export function ExportDialog({ total, ask, onClose }: { total: number; ask: { q: string; created: { from: string; to: string } | null; finder: Finder | null }; onClose: () => void }) {
  const [chosen, setChosen] = useState<ExportColumn[]>(remembered);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { toast } = useToast();
  const named = chosen.some((c) => IDENTIFYING.includes(c));

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const { columns, rows } = await exportPatients(chosen, ask);
      const url = URL.createObjectURL(new Blob([toCsv(columns, rows)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `patients-${clinicToday()}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      try {
        localStorage.setItem(REMEMBER, JSON.stringify(chosen));
      } catch {
        // The choice is only not remembered.
      }
      toast(`${rows.length} patient${rows.length === 1 ? "" : "s"} exported`, "ok");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not export this list");
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Export patients"
      onClose={onClose}
      dismissable={!busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy || !chosen.length} onClick={() => void run()}>
            {busy ? "Exporting…" : `Export ${total} patient${total === 1 ? "" : "s"}`}
          </button>
        </>
      }
    >
      <div className="ex">
        <p className="pt-muted">The list as you see it now, one row a patient, in a file for Excel. Choose the columns.</p>
        {GROUPS.map((g) => (
          <fieldset key={g.title}>
            <legend>{g.title}</legend>
            {g.columns.map((c) => (
              <label key={c}>
                <input type="checkbox" checked={chosen.includes(c)} onChange={(e) => setChosen(e.target.checked ? [...chosen, c] : chosen.filter((x) => x !== c))} />
                {COLUMNS[c]}
              </label>
            ))}
          </fieldset>
        ))}
        {named && (
          <p className="ex-warn" role="status">
            This file will show who your patients are. Keep it safe, and share it only with their agreement.
          </p>
        )}
        <small>Each export is recorded in the activity log.</small>
        {error && (
          <p className="pt-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
