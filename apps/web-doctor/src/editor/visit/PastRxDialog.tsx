import type { ChartPrescription, PatientChart } from "../../api/client";
import { RxTab } from "../../patients/RxTab";
import { Modal } from "./Modal";
import { patientFacts } from "./pastVisit";

/** A found patient's previous prescriptions, before their visit starts: go on with a new one, or from one of these. */
export function PastRxDialog({ chart, doctorId, onStart, onClose }: { chart: PatientChart; doctorId: string; onStart: (past: ChartPrescription | null) => void; onClose: () => void }) {
  const p = chart.patient;
  const n = chart.prescriptions.length;
  return (
    <Modal
      title={p.name}
      wide
      onClose={onClose}
      footer={
        <button type="button" className="rxe-btn is-primary rxe-btn-lg" onClick={() => onStart(null)}>
          + New prescription
        </button>
      }
    >
      <div className="pt-info pt-in">
        <div>
          <p className="pt-muted">{[patientFacts(p), p.phone].filter(Boolean).join(" · ")}</p>
          {p.allergies.length > 0 && <span className="pt-allergy">Allergic to {p.allergies.join(", ")}</span>}
        </div>
        <section>
          <h3 className="rxe-list-title">
            {n} previous {n === 1 ? "prescription" : "prescriptions"}
          </h3>
          <RxTab chart={chart} doctorId={doctorId} onFollowUp={onStart} inDialog />
        </section>
      </div>
    </Modal>
  );
}
