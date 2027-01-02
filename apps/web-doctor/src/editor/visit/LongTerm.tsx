import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState } from "react";
import { getPatientChart, type PatientChart } from "../../api/client";
import { clinicToday } from "../../appointments/days";
import { listLongTerm } from "../../patients/longterm/api";
import { isStopped, overview, overviewText } from "../../patients/longterm/log";
import { LongTermTab, resultsOf } from "../../patients/longterm/LongTermTab";
import { useEditor } from "../store/context";
import { Modal } from "./Modal";

/** Opens the patient's long-term medicines; says when one of their tests is late or due. */
export const LongTermButton = observer(function LongTermButton() {
  const { visit } = useEditor();
  const id = visit.patient?.id ?? "";
  const open = visit.dialog === "longTerm";
  const [sum, setSum] = useState({ active: 0, late: 0, soon: 0 });

  // Again after the log was closed: it may have changed.
  useEffect(() => {
    if (!id || open) return;
    let live = true;
    void (async () => {
      const list = await listLongTerm(id);
      // The results are only needed when there is a test to look for.
      const chart = list.some((m) => m.tests.length && !isStopped(m)) ? await getPatientChart(id) : null;
      if (live) setSum(overview(list, chart ? resultsOf(chart) : [], clinicToday()));
    })().catch(() => {}); // Offline: the button still opens the log, which says what went wrong.
    return () => {
      live = false;
    };
  }, [id, open]);

  return (
    <button type="button" className={`rxe-longterm${sum.late ? " is-late" : sum.soon ? " is-soon" : ""}`} title="Disease-control log (DMARD chart): doses, effect, side effects and tests due" aria-haspopup="dialog" onClick={() => visit.open("longTerm")}>
      {overviewText(sum)}
    </button>
  );
});

/** The log over the editor, so the prescription stays as it is. */
export const LongTermDialog = observer(function LongTermDialog() {
  const { visit, doc, doctorId } = useEditor();
  const id = visit.patient?.id ?? "";
  const [chart, setChart] = useState<PatientChart | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  // A form is open over the log: Esc must not close the log under it.
  const [form, setForm] = useState(false);
  const pad = useMemo(() => doc.content.rx.map((l) => ({ ...l })), [doc.content.rx]);

  useEffect(() => {
    let live = true;
    setError("");
    getPatientChart(id).then(
      (c) => live && setChart(c),
      (e) => live && setError(e instanceof Error ? e.message : "Could not load this patient"),
    );
    return () => {
      live = false;
    };
  }, [id, tries]);

  if (!visit.patient) return null;
  return (
    <Modal title={`Long-term medicines: ${visit.patient.name}`} wide dismissable={!form} onClose={visit.close}>
      <div className="pt-in">
        {error ? (
          <p className="pt-error" role="alert">
            {error}{" "}
            <button type="button" className="rxe-btn" onClick={() => setTries(tries + 1)}>
              Try again
            </button>
          </p>
        ) : chart ? (
          <LongTermTab chart={chart} doctorId={doctorId} pad={pad} onForm={setForm} />
        ) : (
          <p className="pt-muted">Loading…</p>
        )}
      </div>
    </Modal>
  );
});
