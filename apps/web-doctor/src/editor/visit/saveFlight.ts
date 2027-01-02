/**
 * Prescription saves on their way. Kept outside the editor, so a save goes on,
 * and closing the window is still questioned, after the doctor left the page.
 */

import type { SavedRx } from "../store/VisitStore";

/** What happens to the draft of the prescription being saved (DraftSession.hold). */
export type SaveHold = {
  /** The doctor is no longer on the pad this save started from. */
  left(): boolean;
  /** The draft was kept for this save: the doctor left while it was on its way. */
  away(): boolean;
  done(saved: SavedRx): void;
  /** Makes sure the writing is kept as a draft. True when it is. */
  failed(): boolean;
};

export type FlightDeps = {
  patientId: string;
  patientName: string;
  previousId?: string;
  hold: SaveHold;
  sign(): Promise<SavedRx>;
  signOffline(): SavedRx;
  isNetworkError(e: unknown): boolean;
  /** An earlier save of this prescription still waits on this computer. */
  pending(id: string): boolean;
  flushPending(id: string): Promise<void>;
  /** After a successful save, wherever the doctor is. */
  recorded(saved: SavedRx, offline: boolean): void | Promise<void>;
  toast(text: string, kind: "ok" | "err"): void;
  alert(text: string): void;
};

type Target = Pick<EventTarget, "addEventListener" | "removeEventListener">;

const flights = new Map<string, Promise<SavedRx | null>>();

const stay = (e: Event) => e.preventDefault();

let guarded: Target | null = null;

/** Resolves when no save for this patient is on its way. */
export async function saveSettled(patientId: string): Promise<void> {
  await flights.get(patientId);
}

export const saveInFlight = (patientId: string) => flights.has(patientId);

/** Saves one prescription. Resolves with it while the doctor is still on its pad, else null. */
export function flySave(d: FlightDeps, target: Target | undefined = typeof window === "undefined" ? undefined : window): Promise<SavedRx | null> {
  const run = (async () => {
    await null;
    let saved: SavedRx;
    let offline = false;
    try {
      // An earlier offline save must land first, or the server would keep two signed copies.
      if (d.previousId && d.pending(d.previousId)) await d.flushPending(d.previousId);
      if (d.previousId && d.pending(d.previousId)) {
        offline = true;
        saved = d.signOffline();
      } else {
        try {
          saved = await d.sign();
        } catch (e) {
          if (!d.isNetworkError(e)) throw e;
          offline = true;
          saved = d.signOffline();
        }
      }
    } catch (e) {
      const why = e instanceof Error && e.message ? e.message : "Could not save. Check the internet connection and try again.";
      const away = d.hold.away();
      let kept = false;
      try {
        kept = d.hold.failed();
      } catch (err) {
        console.warn("Could not keep the draft", err);
      }
      if (!away) d.toast(why, "err");
      else {
        const text = `${d.patientName}'s prescription was not saved: ${why.replace(/[.\s]+$/, "")}.${kept ? " It is kept as a draft. Find it under More, Drafts." : ""}`;
        d.toast(text, "err");
        // A toast is gone in seconds; this one must be seen.
        d.alert(text);
      }
      return null;
    }
    // It is saved now: nothing after this may sign it a second time or call it failed.
    try {
      d.hold.done(saved);
    } catch (e) {
      console.warn("Could not clear the draft", e);
    }
    try {
      await d.recorded(saved, offline);
    } catch (e) {
      console.warn("Saved, but a later step failed", e);
    }
    return d.hold.left() ? null : saved;
  })().finally(() => {
    if (flights.get(d.patientId) === run) flights.delete(d.patientId);
    if (!flights.size && guarded) {
      guarded.removeEventListener("beforeunload", stay);
      guarded = null;
    }
  });
  flights.set(d.patientId, run);
  if (!guarded && target) {
    guarded = target;
    target.addEventListener("beforeunload", stay);
  }
  return run;
}
