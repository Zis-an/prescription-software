import { observer } from "mobx-react-lite";
import { useEditor } from "../store/context";
import { useVisitActions } from "./actions";
import { draftWhen } from "./draftWhen";

/** Offers the unsaved prescription found for the patient just opened (O-05). */
export const DraftBanner = observer(function DraftBanner() {
  const { visit, drafts } = useEditor();
  const { restoreDraft, discardDraft } = useVisitActions();
  const d = visit.draftOffer;
  if (!d) return null;
  const gist = d.content.dx[0]?.label ?? d.content.cc[0]?.label ?? d.content.rx[0]?.brand;
  return (
    <div className="rxe-draft" role="status">
      <span>
        Unsaved prescription for <strong>{d.patient.name}</strong> from {draftWhen(d.savedAt)}
        {gist ? ` (${gist})` : ""}.
        {drafts.holdsWriting ? " What is on the pad now is kept as a separate draft." : ""}
        {visit.draftMore ? ` ${visit.draftMore} more in Drafts.` : ""}
      </span>
      <span className="rxe-draft-actions">
        <button type="button" className="rxe-btn is-primary" onClick={restoreDraft}>
          Restore
        </button>
        <button type="button" className="rxe-link" onClick={() => void discardDraft()}>
          Discard
        </button>
      </span>
    </div>
  );
});
