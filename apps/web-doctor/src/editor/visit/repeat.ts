/** Rules shared by every way of repeating a past prescription. */

import type { Prescription } from "../../api/types";
import type { SavedRx } from "../store/VisitStore";

/**
 * "Repeat last visit" is offered until this visit's prescription is saved.
 * After that the list of past visits is out of date, and repeating would
 * quietly start a second prescription for the same visit.
 */
export const canRepeatLast = (v: { patient: unknown; lastVisit: unknown; saved: SavedRx | null }) => !!v.patient && !!v.lastVisit && !v.saved;

/** Repeating always starts a prescription of its own: a saved one on the pad is left as it is. */
export function startRepeat(visit: { saved: SavedRx | null; setSaved(s: SavedRx | null): void }, drafts: { blank(): void; replaced(): void }, copy: () => void) {
  if (visit.saved) {
    drafts.blank();
    visit.setSaved(null);
  }
  copy();
  drafts.replaced();
}

/** Past visits with one saved in this session put first, so "last" means that one. */
export function withSaved(list: Prescription[], saved: Prescription, previousId?: string): Prescription[] {
  return [saved, ...list.filter((r) => r.id !== saved.id && r.id !== previousId)];
}
