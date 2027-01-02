import { observer } from "mobx-react-lite";
import { getDialog } from "../../lib/dialog";
import { useEditor } from "../store/context";
import { useVisitActions } from "./actions";
import { usePopMenu } from "./usePopMenu";

/** New prescription for the next patient; the arrow has a blank one for the same patient. */
export const NewRxButton = observer(function NewRxButton() {
  const { visit, doc, drafts } = useEditor();
  const { newPrescription, blankPrescription, isSavedNow } = useVisitActions();
  const { open, setOpen, root } = usePopMenu();

  /** `keepsDraft`: a draft the doctor saved is not lost by going on. */
  const start = async (go: () => void, title: string, keepsDraft: boolean) => {
    setOpen(false);
    const safe = !doc.hasWriting || isSavedNow() || (keepsDraft && (visit.draftKept || drafts.saving));
    if (safe || (await getDialog().confirm("This prescription is not saved. Clear it and start a new one?", { title, confirmText: "Clear", danger: true }))) go();
  };

  return (
    <div className="rxe-split" ref={root}>
      <button type="button" className="rxe-btn is-primary" title="Clear the pad and choose the next patient" onClick={() => void start(newPrescription, "New prescription", true)}>
        New prescription
      </button>
      <button type="button" className="rxe-btn is-primary rxe-split-more" aria-label="More ways to start" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="rxe-popmenu is-down" role="menu">
          <button type="button" role="menuitem" onClick={() => void start(blankPrescription, "Blank prescription", false)}>
            Blank prescription
            <small>{visit.patient ? `Empty pad, still for ${visit.patient.name}` : "Empty the pad"}</small>
          </button>
          <button
            type="button"
            role="menuitem"
            aria-keyshortcuts="F2"
            onClick={() => {
              setOpen(false);
              visit.open("patient");
            }}
          >
            {visit.patient ? "Change patient" : "Select patient"}
            <small>F2</small>
          </button>
        </div>
      )}
    </div>
  );
});
