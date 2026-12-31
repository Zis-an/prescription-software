import { observer } from "mobx-react-lite";
import { useCallback, useEffect, useState } from "react";
import { getPatientChart, type PatientChart } from "../../api/client";
import { PatientDetails } from "../../patients/PatientDetails";
import { PatientEditDialog } from "../../patients/PatientEditDialog";
import { patientCode } from "../../patients/patientCode";
import { RxTab } from "../../patients/RxTab";
import { useEditor } from "../store/context";
import { Modal } from "./Modal";
import { patientFacts } from "./pastVisit";
import { useRestart } from "./useRestart";

/** The open patient's details, last vitals and previous prescriptions, over the editor. */
export const PatientInfoDialog = observer(function PatientInfoDialog() {
  const { visit, doctorId } = useEditor();
  const restart = useRestart();
  const [chart, setChart] = useState<PatientChart | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const id = visit.patient?.id ?? "";

  const load = useCallback(() => {
    setError("");
    return getPatientChart(id).then(
      (c) => {
        setChart(c);
        return c;
      },
      (e) => {
        setError(e instanceof Error ? e.message : "Could not load this patient");
        return null;
      },
    );
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!visit.patient) return null;
  const p = chart?.patient ?? visit.patient;

  // One at a time, so Esc closes the form and not the dialog under it.
  if (editing && chart) {
    return (
      <PatientEditDialog
        patient={p}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          void load().then((c) => c && visit.updatePatient(c.patient));
        }}
      />
    );
  }

  return (
    <Modal
      title="Patient information"
      wide
      onClose={visit.close}
      actions={
        chart && (
          <button type="button" className="rxe-btn" onClick={() => setEditing(true)}>
            Edit
          </button>
        )
      }
    >
      <div className="pt-info pt-in">
        <div>
          <strong className="rxe-patient-name">{p.name}</strong>
          <p className="pt-muted">{[patientCode(p.patientNo), patientFacts(p), p.phone].filter(Boolean).join(" · ")}</p>
          {(p.referredBy?.length ?? 0) > 0 && <p className="pt-muted">Referred by {p.referredBy!.join(", ")}</p>}
          {p.allergies.length > 0 && <span className="pt-allergy">Allergic to {p.allergies.join(", ")}</span>}
        </div>
        {error && (
          <p className="pt-error" role="alert">
            {error}{" "}
            <button type="button" className="rxe-btn" onClick={() => void load()}>
              Try again
            </button>
          </p>
        )}
        {!chart && !error && <p className="pt-muted">Loading…</p>}
        {chart && (
          <>
            <PatientDetails chart={chart} />
            <section>
              <h3 className="rxe-list-title">Previous prescriptions · {chart.prescriptions.length}</h3>
              <RxTab chart={chart} doctorId={doctorId} onFollowUp={(rx) => void restart(rx)} inDialog />
            </section>
          </>
        )}
      </div>
    </Modal>
  );
});
