import { observer } from "mobx-react-lite";
import { ChamberDayCloseControl } from "../../accounts/ChamberDayCloseControl";
import { contentForGroup } from "../../groups/apply";
import { useEditor } from "../store/context";
import { blocking, rxAlerts } from "../safety/rxSafety";
import { useVisitActions } from "./actions";
import { getOrgPublicCached } from "../../lib/orgControls";
import { usePopMenu } from "./usePopMenu";

type Act = { label: string; run: () => void; disabled?: boolean; title?: string };

/**
 * Sticky bar at the bottom: save state on the left (with Undo right after a
 * group or template), then the actions, Save & Print last. More opens the
 * ones used less; on small screens it also holds the buttons that do not fit.
 */
export const ActionBar = observer(function ActionBar({ chamberId }: { chamberId: string }) {
  const { visit, doc, ui } = useEditor();
  const stops = blocking(rxAlerts(visit.patient, doc.content));
  const { save, saveAndPrint, savePdf, saveDraft, isSavedNow } = useVisitActions();
  const { open, setOpen, root } = usePopMenu();
  const savedNow = isSavedNow();
  const changed = !!visit.saved && !savedNow;
  const busy = visit.busy !== null;
  const n = doc.total;

  let status: string;
  if (savedNow) status = `Saved, verify code ${visit.saved?.verifyCode ?? "—"}`;
  else if (changed) status = "Changed after saving: save again to keep the changes";
  else if (doc.isEmpty) status = "Empty prescription";
  else status = `${visit.draftKept ? "Draft" : "Not saved"}, ${n} ${n === 1 ? "item" : "items"}`;

  const nothing = doc.hasWriting ? undefined : "Write the prescription first";
  const draft: Act = { label: "Save draft", run: () => void saveDraft(), disabled: !doc.hasWriting || savedNow, title: nothing ?? "Keep it on this computer and finish it later" };
  const template: Act = {
    label: "Save as template",
    run: () => visit.openBuilder({ section: "all", name: doc.content.dx[0]?.label, content: contentForGroup(doc.content, "all") }),
    disabled: !doc.hasWriting,
    title: nothing ?? "Name this prescription and keep it as a template",
  };
  // The administrator can lock templates.
  const templates = getOrgPublicCached().features.doctorItems !== false;
  const sms: Act = { label: "Send SMS", run: () => visit.open("sms") };
  const preview: Act = { label: "Print preview", run: () => visit.open("preview"), title: "Ctrl + P" };
  const more: Act[] = [
    { label: "Print options", run: () => visit.open("printOptions"), title: "Leave parts out of this printing" },
    { label: visit.busy === "pdf" ? "Making the PDF…" : "Save as PDF", run: () => void savePdf(), disabled: busy || doc.isEmpty },
    { label: "Layout", run: () => ui.setLayoutOpen(true), title: "Columns and order of the sections on this screen" },
    { label: "Drafts", run: () => visit.open("drafts") },
  ];

  const item = (a: Act, cls = "") => (
    <button
      key={a.label}
      type="button"
      role="menuitem"
      className={cls}
      disabled={a.disabled}
      title={a.title}
      onClick={() => {
        setOpen(false);
        a.run();
      }}
    >
      {a.label}
    </button>
  );
  const button = (a: Act, cls: string) => (
    <button key={a.label} type="button" className={`rxe-btn ${cls}`} disabled={a.disabled} title={a.title} onClick={a.run}>
      {a.label}
    </button>
  );

  return (
    <footer className="rxe-actionbar" aria-label="Prescription actions">
      <div className="rxe-actionbar-info">
        <span className={`rxe-actionbar-status${savedNow ? " is-ok" : changed ? " is-warn" : ""}`} role="status">
          {status}
        </span>
        {doc.canUndoApply && doc.lastApply && (
          <span className="rxe-undo" role="status">
            {doc.lastApply.added < 0 ? "Removed" : "Applied"} “{doc.lastApply.name}”
            <button type="button" className="rxe-link" onClick={doc.undoApply}>
              Undo
            </button>
          </span>
        )}
        {stops.length > 0 && (
          <button type="button" className="rxe-link rxe-actionbar-alert" onClick={() => (stops[0].treatment ? ui.open("plan", "form:oncology-treatment", stops[0].treatment.line) : ui.open("rx", "list"))}>
            {stops.length} safety alert{stops.length > 1 ? "s" : ""} in {stops[0].treatment ? "Oncology treatment" : "Rx"}
          </button>
        )}
      </div>
      {button(draft, "is-quiet in-wide")}
      {templates && button(template, "is-quiet in-wide")}
      {button(sms, "is-quiet in-wide")}
      {button(preview, "in-mid")}
      <button type="button" className="rxe-btn" disabled={busy || savedNow} onClick={() => void save()}>
        {visit.busy === "save" ? "Saving…" : savedNow ? "Saved" : "Save"}
      </button>
      <button type="button" className="rxe-btn is-primary" disabled={busy} onClick={() => void saveAndPrint()} aria-keyshortcuts="Control+Enter" title="Ctrl + Enter">
        {savedNow ? "Print again" : "Save & Print"}
      </button>
      <div className="rxe-dial" ref={root}>
        <button type="button" className={`rxe-dial-btn${open ? " is-open" : ""}`} aria-label="More actions" aria-haspopup="menu" aria-expanded={open} title="More" onClick={() => setOpen(!open)}>
          <span aria-hidden="true">+</span>
        </button>
        {open && (
          <div className="rxe-dial-list" role="menu">
            {chamberId && <ChamberDayCloseControl chamberId={chamberId} compact />}
            {more.map((a) => item(a))}
            {item(sms, "from-wide")}
            {templates && item(template, "from-wide")}
            {item(draft, "from-wide")}
            {item(preview, "from-mid")}
          </div>
        )}
      </div>
    </footer>
  );
});
