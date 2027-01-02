import { observer } from "mobx-react-lite";
import { useState } from "react";
import { oncologyTreatment } from "../sections/specialties/oncology/treatment";
import { useEditor } from "../store/context";
import { encodeOverride, INTERACTION_SHEET, MAX_INTERACTION_REASON, type DrugPair } from "./interactionOverrides";
import { rxAlerts, treatmentAlerts, type RxAlert } from "./rxSafety";

/** The server keeps this many letters of a form field. */
const MAX_REASON = 500;

/**
 * Safety alerts for the medicines written, at the top of the Rx editor: red
 * blocks saving until overridden with a reason, amber is asked about at save.
 */
export const RxSafety = observer(function RxSafety() {
  const { doc, visit } = useEditor();
  return <AlertList alerts={rxAlerts(visit.patient, doc.content)} label="Medicine safety alerts" />;
});

/** The alerts about the oncology treatment's medicines, where they are chosen. */
export const TreatmentSafety = observer(function TreatmentSafety() {
  const { doc, visit } = useEditor();
  return <AlertList alerts={treatmentAlerts(visit.patient, doc.content)} label="Treatment safety alerts" />;
});

/** Where the doctor writes why two interacting medicines are given together. */
function PairReason({ pair, message }: { pair: DrugPair; message: string }) {
  const { doc } = useEditor();
  const [text, setText] = useState("");
  const reason = text.trim();
  return (
    <form
      className="rxe-safety-reason"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason) doc.setSpecialtyField(INTERACTION_SHEET, pair.key, encodeOverride(pair, reason));
      }}
    >
      <label>
        <span>Reason for giving these together (kept in the prescription)</span>
        <input
          type="text"
          value={text}
          maxLength={MAX_INTERACTION_REASON}
          placeholder="Why is it safe for this patient?"
          aria-label={`Reason to override: ${message}`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl + Enter saves the prescription: take the typed reason along.
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && reason) doc.setSpecialtyField(INTERACTION_SHEET, pair.key, encodeOverride(pair, reason));
          }}
        />
      </label>
      <button type="submit" className="rxe-btn" disabled={!reason}>
        Give anyway
      </button>
    </form>
  );
}

const AlertList = observer(function AlertList({ alerts, label }: { alerts: RxAlert[]; label: string }) {
  const { doc } = useEditor();
  const shown = alerts.filter((a) => a.severity !== "info");
  if (!shown.length) return null;

  const setReason = (a: RxAlert, reason: string) => {
    if (a.treatment) doc.setSpecialtyField(oncologyTreatment.id, a.treatment.reasonField, reason.slice(0, MAX_REASON));
    else if (a.pair) doc.setSpecialtyField(INTERACTION_SHEET, a.pair.key, encodeOverride(a.pair, reason));
    else if (a.line != null) doc.updateItem("rx", a.line, { allergyOverride: reason || undefined });
  };
  const override = (a: RxAlert) => {
    const reason = window.prompt(`${a.message}\n\nWhy is it safe to give? (kept in the prescription)`, "");
    if (reason?.trim()) setReason(a, reason.trim());
  };

  return (
    <ul className="rxe-safety" aria-label={label}>
      {shown.map((a) => (
        <li key={a.pair?.key ?? a.id} className={`is-${a.overridden ? "overridden" : a.severity}${a.pair && !a.overridden ? " has-reason" : ""}`}>
          <span>
            {a.message}
            {a.overridden && <small> · Overridden: {a.overridden}</small>}
          </span>
          {a.pair && !a.overridden && <PairReason pair={a.pair} message={a.message} />}
          {a.severity === "high" && (a.line != null || a.treatment || (a.pair && a.overridden)) && (
            a.overridden ? (
              <button type="button" className="rxe-link" onClick={() => setReason(a, "")}>
                Undo override
              </button>
            ) : (
              <span className="rxe-safety-actions">
                {a.line != null && (
                  <button type="button" className="rxe-link is-danger" onClick={() => doc.removeItem("rx", a.line!)}>
                    Remove medicine
                  </button>
                )}
                <button type="button" className="rxe-link" onClick={() => override(a)}>
                  Give anyway…
                </button>
              </span>
            )
          )}
        </li>
      ))}
    </ul>
  );
});
