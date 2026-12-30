import type { Prescription } from "../../api/types";
import { getDialog } from "../../lib/dialog";
import { useEditor } from "../store/context";
import { useVisitActions } from "./actions";

/** A new prescription for the patient who is open: blank, or from a past one. Asks before unsaved writing goes. */
export function useRestart() {
  const { visit, doc } = useEditor();
  const { blankPrescription, repeatPast, isSavedNow } = useVisitActions();
  return async (past: Prescription | null) => {
    // Closed first, so Esc answers the question and not the dialog under it.
    visit.close();
    const safe = !doc.hasWriting || isSavedNow();
    const sure =
      safe ||
      (await getDialog().confirm(past ? "Replace what is written now with this prescription?" : "This prescription is not saved. Clear it and start a new one?", {
        title: past ? "Follow-up" : "New prescription",
        confirmText: past ? "Replace" : "Clear",
        danger: !past,
      }));
    if (!sure) return;
    if (past) repeatPast(past);
    else blankPrescription();
  };
}
