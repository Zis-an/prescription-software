import { observer } from "mobx-react-lite";
import { useEffect, useState } from "react";
import { useAuth } from "../../lib/auth";
import {
  doctorDoesOwnIntake,
  loadChamberHasAssistant,
  refreshChamberDeskStatus,
  subscribeChamberDesk,
} from "../../lib/chamberAssistantPref";
import { getDialog } from "../../lib/dialog";
import {
  installSampleAyeshaRahmanSignature,
  isAyeshaRahmanDoctor,
  loadDoctorSignature,
} from "../../lib/doctorSignature";
import { askedLastTime } from "../sections/investigation/Editor/AskedLastTime";
import { useEditor } from "../store/context";
import { useVisitActions } from "./actions";
import { canRepeatLast } from "./repeat";
import { LongTermButton } from "./LongTerm";
import { patientFacts, shortDate } from "./pastVisit";

/**
 * Top of the editor: the patient, or (before one is chosen) buttons to
 * search for one or add a new one. With a patient: allergies, conditions
 * and last visit.
 */
export const PatientBar = observer(function PatientBar() {
  const { visit, doc, ui } = useEditor();
  const { session } = useAuth();
  const p = visit.patient;
  const [, setDeskTick] = useState(0);
  const activeChamber =
    session?.chambers.find((c) => c.id === session.activeChamberId) || session?.chambers[0] || null;
  const chamberId = activeChamber?.id || "";
  const solo = doctorDoesOwnIntake(chamberId);
  const hasAssistant = loadChamberHasAssistant(chamberId);

  useEffect(() => subscribeChamberDesk(() => setDeskTick((n) => n + 1)), []);

  useEffect(() => {
    if (!chamberId) return;
    void refreshChamberDeskStatus(chamberId);
  }, [chamberId]);

  useEffect(() => {
    const name = session?.doctor?.name;
    // Demo doctor: sample signature, unless one was uploaded in the print profile.
    if (!isAyeshaRahmanDoctor(name) || loadDoctorSignature()) return;
    installSampleAyeshaRahmanSignature();
  }, [session?.doctor?.name]);

  if (!p) {
    return (
      <div className="rxe-patientbar is-empty">
        <div className="rxe-patientbar-empty-text">
          <strong>No patient selected</strong>
          <span className="rxe-muted">
            {solo
              ? "Choose the patient to save, print or send this prescription. You can start writing first."
              : hasAssistant === "unset"
                ? "Loading chamber desk status…"
                : "Assistant is present — open today’s serial to prescribe. Mark Absent today under Patient if you need to add patients yourself."}
          </span>
        </div>
        <button
          type="button"
          className="rxe-btn is-primary"
          onClick={() => visit.open("patient")}
          aria-keyshortcuts="F2"
        >
          {solo ? "Search or select patient" : "Today’s serial"}
        </button>
        {solo ? (
          <button type="button" className="rxe-btn" onClick={() => visit.open("patientNew")}>
            + Add patient
          </button>
        ) : null}
      </div>
    );
  }

  const last = visit.lastVisit;
  const asked = askedLastTime(visit, doc.content);
  return (
    <div className="rxe-patientbar">
      <div className="rxe-patientbar-main">
        <div className="rxe-patientbar-line">
          <h1 className="rxe-patient-name">{p.name}</h1>
          <button type="button" className="rxe-icon-btn rxe-info-btn" aria-label="Patient information" title="Patient information" aria-haspopup="dialog" onClick={() => visit.open("patientInfo")}>
            <svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <circle cx="8" cy="8" r="6.5" />
              <path d="M8 7.4v3.6M8 4.9v.1" />
            </svg>
          </button>
          <span className="rxe-patient-facts">{patientFacts(p)}</span>
          {p.phone && <span className="rxe-patient-facts">{p.phone}</span>}
          {visit.queueRow && <span className="rxe-serial-tag">Serial {visit.queueRow.serial}</span>}
          <LongTermButton key={p.id} />
        </div>
        <div className="rxe-patientbar-line is-small">
          {p.allergies.length > 0 && <span className="rxe-allergy">Allergic to {p.allergies.join(", ")}</span>}
          {p.conditions.length > 0 && <span>{p.conditions.join(", ")}</span>}
          {visit.pastRxLoading ? (
            <span className="rxe-muted">Loading past visits…</span>
          ) : last ? (
            <span className="rxe-muted">
              Last visit {shortDate(last.authoredOn)}
              {last.diagnosis ? `: ${last.diagnosis.split("\n")[0]}` : ""}, {visit.pastRx.length} past
            </span>
          ) : (
            <span className="rxe-muted">First visit</span>
          )}
          {asked && (
            <button type="button" className="rxe-link" title="Open Investigation" onClick={() => ui.open("inv", "list")}>
              Tests asked for: {asked.tests.join(", ")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

/** Copies the last visit's prescription, for a patient who has one, until this visit is saved. */
export const RepeatLastButton = observer(function RepeatLastButton() {
  const { visit, doc } = useEditor();
  const { repeatLast } = useVisitActions();
  if (!canRepeatLast(visit)) return null;
  const run = async () => {
    const sure =
      doc.isEmpty ||
      (await getDialog().confirm("Replace what is written now with the last visit's prescription?", {
        title: "Repeat last visit",
        confirmText: "Replace",
      }));
    if (sure) repeatLast();
  };
  return (
    <button type="button" className="rxe-btn" disabled={visit.busy === "save"} onClick={() => void run()}>
      Repeat last visit
    </button>
  );
});
