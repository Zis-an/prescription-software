import { observer } from "mobx-react-lite";
import { useEffect, useState } from "react";
import { deleteDraft, listDrafts, type Draft } from "../../doctorData/drafts";
import { getDialog } from "../../lib/dialog";
import { useEditor } from "../store/context";
import { useVisitActions } from "./actions";
import { when } from "./DraftBanner";
import { Modal } from "./Modal";
import { patientFacts } from "./pastVisit";

const gist = (d: Draft) => {
  const n = d.content.rx.length;
  return [d.content.dx[0]?.label ?? d.content.cc[0]?.label, n ? `${n} ${n === 1 ? "medicine" : "medicines"}` : ""].filter(Boolean).join(", ");
};

/** Unsaved prescriptions kept on this computer, one per patient. */
export const DraftsDialog = observer(function DraftsDialog() {
  const { visit, doc, doctorId } = useEditor();
  const { openDraft, isSavedNow } = useVisitActions();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);

  useEffect(() => {
    void listDrafts(doctorId).then(setDrafts);
  }, [doctorId]);

  const open = async (d: Draft) => {
    // Another patient's writing is kept as a draft by itself; this patient has one draft only.
    const replaces = visit.patient?.id === d.id && doc.hasWriting && !isSavedNow() && JSON.stringify(doc.toContent()) !== JSON.stringify(d.content);
    if (replaces && !(await getDialog().confirm("Replace what is written now with this draft?", { title: "Open draft", confirmText: "Replace" }))) return;
    await openDraft(d);
  };

  const remove = async (d: Draft) => {
    if (!(await getDialog().confirm(`Delete the draft for ${d.patient.name}?`, { title: "Delete draft", confirmText: "Delete", danger: true }))) return;
    await deleteDraft(doctorId, d.id);
    if (visit.patient?.id === d.id) {
      visit.keepDraft(false);
      if (visit.draftOffer) visit.offerDraft(null);
    }
    setDrafts((all) => all?.filter((x) => x.id !== d.id) ?? null);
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
              <button type="button" className="rxe-drafts-open" onClick={() => void open(d)}>
                <strong>{d.patient.name}</strong> <span className="rxe-muted">{patientFacts(d.patient)}</span>
                <span>{gist(d)}</span>
                <span className="rxe-muted">{when(d.savedAt)}</span>
              </button>
              <button type="button" className="rxe-link is-danger" aria-label={`Delete the draft for ${d.patient.name}`} onClick={() => void remove(d)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="rxe-hint">Drafts stay on this computer for 14 days.</p>
    </Modal>
  );
});
