import { configure, reaction, toJS } from "mobx";
import { allowedContent } from "../../catalog/blocklist";
import { draftStore, onDraftsExit, refreshDrafts } from "../../doctorData/drafts";
import type { RxContentV2 } from "../content";
import { editorSpecialty } from "../sections/specialties/doctorSpecialty";
import { staleResults } from "../sections/specialties/forms";
import { formPatient } from "../sections/specialties/forms/patient";
import { getItem, subscribeItems } from "../../doctorData/items";
import { loadPrefs, normalizePrefs, savePrefs } from "./editorPrefs";
import { DraftSession } from "./draftSession";
import { EditorUi } from "./EditorUi";
import { RxDocument } from "./RxDocument";
import { VisitStore } from "./VisitStore";

// Every state change goes through an action (STATE_MANAGEMENT.md §4).
configure({ enforceActions: "observed" });

export type EditorRootInit = {
  doctorId: string;
  content?: RxContentV2;
  /** Specialty from the doctor's profile; picks the special editors. */
  specialty?: string;
  /** A scratch editor for building a group or template. */
  forGroup?: boolean;
};

/**
 * One store tree per open prescription. Create it when the visit opens,
 * call `start()` from an effect, and call the returned disposer on unmount.
 */
export class EditorRoot {
  readonly doctorId: string;
  readonly specialty: string | undefined;
  readonly doc: RxDocument;
  readonly ui: EditorUi;
  readonly visit = new VisitStore();
  readonly drafts: DraftSession;
  /** Shows a message about drafts changed on another device. */
  onDraftNotice: ((text: string) => void) | null = null;

  constructor(init: EditorRootInit) {
    this.doctorId = init.doctorId;
    this.specialty = init.specialty;
    this.doc = new RxDocument(init.content);
    this.ui = new EditorUi(loadPrefs(init.doctorId, editorSpecialty(init.specialty)), init);
    this.drafts = new DraftSession({
      store: draftStore(init.doctorId),
      pad: {
        read: () => ({ content: this.doc.toContent(), writing: this.doc.hasWriting }),
        write: (content) => this.doc.replace(allowedContent(content).content),
      },
      saved: { get: () => (this.visit.saved ? toJS(this.visit.saved) : null), set: (s) => this.visit.setSaved(s) },
      show: (v) => this.visit.showDrafts(v),
      refresh: () => refreshDrafts(init.doctorId),
      notify: (text) => this.onDraftNotice?.(text),
    });
  }

  /** Starts side effects: prefs persistence and draft autosave (O-05). */
  start(): () => void {
    let saved = JSON.stringify(this.ui.prefs);
    const stopPrefs = reaction(
      () => this.ui.prefs,
      (prefs) => {
        const json = JSON.stringify(prefs);
        if (json === saved) return;
        saved = json;
        savePrefs(this.doctorId, prefs);
      },
      { delay: 300 },
    );
    // Another device changed this doctor's layout. Apply it without writing it back.
    const stopRemote = subscribeItems(() => {
      if (this.ui.layoutOpen) return;
      const item = getItem("prefs", "editor");
      if (!item?.data) return;
      const next = normalizePrefs(item.data, editorSpecialty(this.specialty));
      const json = JSON.stringify(next);
      if (json === saved) return;
      // Keep a local edit that has not been saved yet.
      if (JSON.stringify(this.ui.prefs) !== saved) return;
      saved = json;
      this.ui.applyPrefs(next);
    });
    // Keep what is written for this patient until it is saved.
    const stopRemoteDrafts = this.drafts.listen();
    const stopDraft = reaction(
      () => JSON.stringify(this.doc.content),
      () => this.drafts.touch(),
    );
    const stopExit = onDraftsExit(() => this.drafts.flush(true));
    // An added result (carboplatin dose) follows the weight, age and its other
    // inputs even when its form is closed, and goes when one of them is missing.
    const stopResults = reaction(
      () => (this.visit.patient ? staleResults(this.doc.content, formPatient(this.visit.patient, this.doc.content)) : []),
      (stale) => {
        for (const s of stale) this.doc.setSpecialtyField(s.formId, s.field, s.value);
      },
    );
    return () => {
      stopResults();
      stopPrefs();
      stopRemote();
      stopDraft();
      stopExit();
      stopRemoteDrafts();
      // An edit from the last moment is saved too.
      this.drafts.flush(true);
    };
  }
}
