import { observer } from "mobx-react-lite";
import { useEffect, useState } from "react";
import { DRAFT_DAYS, draftStore, refreshDrafts, type Draft } from "../../doctorData/drafts";
import { getDialog } from "../../lib/dialog";
import { useEditor } from "../store/context";
import { useVisitActions } from "./actions";
import { draftWhen } from "./draftWhen";
import { Modal } from "./Modal";
import { patientFacts } from "./pastVisit";

const gist = (d: Draft) => {
  const n = d.content.rx.length;
  return [d.content.dx[0]?.label ?? d.content.cc[0]?.label, n ? `${n} ${n === 1 ? "medicine" : "medicines"}` : ""].filter(Boolean).join(", ");
};

/** The doctor's unfinished prescriptions, from all their devices. */
export const DraftsDialog = observer(function DraftsDialog() {
  const { visit, doctorId, drafts: session } = useEditor();
  const { openDraft } = useVisitActions();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);

  useEffect(() => {
    const store = draftStore(doctorId);
    const show = () => setDrafts(store.list());
    let live = true;
    void store.ready().then(() => {
      if (!live) return;
      session.flush(true);
      show();
    });
    void refreshDrafts(doctorId);
    const stop = store.watch(show);
    return () => {
      live = false;
      stop();
    };
  }, [doctorId, session]);

  const remove = async (d: Draft) => {
    if (!(await getDialog().confirm(`Delete the draft for ${d.patient.name} from all your devices?`, { title: "Delete draft", confirmText: "Delete", danger: true }))) return;
    void draftStore(doctorId).remove(d.id);
    session.forget(d.id);
  };

  return (
    <Modal title="Drafts" onClose={visit.close}>
      {!drafts ? (
        <p className="rxe-muted">Loading drafts…</p>
      ) : drafts.length === 0 ? (
        <p className="rxe-muted">No drafts. Press Save draft to finish a prescription later.</p>
      ) : (
        <ul className="rxe-drafts">
          {drafts.map((d) => (
            <li key={d.id}>
              <button type="button" className="rxe-drafts-open" onClick={() => void openDraft(d)}>
                <strong>{d.patient.name}</strong> <span className="rxe-muted">{patientFacts(d.patient)}</span>
                <span>{gist(d)}</span>
                <span className="rxe-muted">
                  {draftWhen(d.savedAt)}
                  {d.id === session.activeId ? " · Open now" : ""}
                  {d.waiting ? " · Waiting to sync" : ""}
                </span>
              </button>
              <button type="button" className="rxe-link is-danger" aria-label={`Delete the draft for ${d.patient.name}`} onClick={() => void remove(d)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="rxe-hint">Drafts are kept for {DRAFT_DAYS} days and are available on all your devices.</p>
    </Modal>
  );
});
