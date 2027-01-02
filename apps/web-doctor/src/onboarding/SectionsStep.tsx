import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState } from "react";
import { useCatalog } from "../catalog/catalog";
import { itemsReady } from "../doctorData/items";
import { sectionLabel, useAllTemplates } from "../editor/components/groups/useTemplates";
import type { GroupView } from "../editor/components/groups/GroupCard";
import { getSection, offersSection, type PadColumn, type SectionKey } from "../editor/sections";
import { loadPrefs, normalizePrefs, savePrefs } from "../editor/store/editorPrefs";
import { EditorUi } from "../editor/store/EditorUi";
import { groupItems, type GroupSection } from "../groups/apply";
import { saveGroup } from "../groups/store";
import { useAuth } from "../lib/auth";
import { getOrgPublicCached } from "../lib/orgControls";
import { useToast } from "../lib/toast";
import { templatesToOffer } from "./model";

/**
 * Step 3: the sections of the doctor's specialty, each with its ready-made
 * templates. Nothing is ticked for them: a template joins their account only
 * when they accept it.
 */
export const SectionsStep = observer(function SectionsStep({ first, onBack, onDone }: { first: boolean; onBack: () => void; onDone: () => Promise<void> }) {
  const { session } = useAuth();
  const { toast } = useToast();
  const doctor = session?.doctor;
  const doctorId = doctor?.id ?? "";
  // The editor's own layout state, so moving and hiding follow the same rules.
  const [ui] = useState(() => new EditorUi(normalizePrefs(null), { specialty: doctor?.specialty }));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void itemsReady().then(() => {
      if (!live) return;
      // A new doctor gets the layout of the specialty just chosen; anyone else continues with theirs.
      ui.applyPrefs(first ? normalizePrefs(null, ui.specialty) : loadPrefs(doctorId, ui.specialty));
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, [ui, doctorId, first]);

  const { index } = useCatalog();
  const canSave = getOrgPublicCached().features.doctorItems !== false;
  const all = useAllTemplates((key) => offersSection(key, ui.specialty));
  const offers = useMemo(() => (canSave && index ? templatesToOffer(all.filter((t) => t.owner === "preset")) : new Map<GroupSection, GroupView[]>()), [all, canSave, index]);
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  /** Those already in the doctor's account are not among the presets any more. */
  const open = (section: GroupSection) => (section !== "all" && ui.isHidden(section) ? [] : offers.get(section) ?? []);
  const accept = (list: GroupView[], on: boolean) =>
    setAccepted((prev) => {
      const next = new Set(prev);
      for (const t of list) on ? next.add(t.id) : next.delete(t.id);
      return next;
    });

  // Turned off for the whole clinic: not the doctor's to turn on.
  const locked = (k: SectionKey) => ui.isHidden(k) && !ui.layout.hidden.includes(k);
  const keysOf = (column: PadColumn) => ui.layout[column].filter((k) => offersSection(k, ui.specialty) && !locked(k));
  const everything = [...[...keysOf("left"), ...keysOf("right")].flatMap(open), ...open("all")];
  const chosen = everything.filter((t) => accepted.has(t.id));

  const finish = async () => {
    setBusy(true);
    savePrefs(doctorId, ui.prefs);
    for (const t of chosen) saveGroup({ section: t.section, name: t.name, content: t.content });
    toast(chosen.length ? `Setup saved. ${chosen.length} template${chosen.length === 1 ? "" : "s"} added to your account.` : "Setup saved", "ok");
    await onDone();
  };

  if (!ready) return <p className="muted">Loading…</p>;

  const templates = (section: GroupSection) => {
    const list = open(section);
    if (!list.length) return null;
    const allOn = list.every((t) => accepted.has(t.id));
    return (
      <div className="ob-tpls">
        <div className="ob-tpls-head">
          <span className="muted small">Ready-made templates</span>
          {list.length > 1 && (
            <button type="button" className="ob-link" onClick={() => accept(list, !allOn)} aria-label={`${allOn ? "Clear" : "Accept all"}: ${sectionLabel(section)}`}>
              {allOn ? "Clear" : "Accept all"}
            </button>
          )}
        </div>
        <ul>
          {list.map((t) => (
            <TemplateRow key={t.id} template={t} on={accepted.has(t.id)} onChange={(on) => accept([t], on)} />
          ))}
        </ul>
      </div>
    );
  };

  const column = (col: PadColumn) => {
    const keys = keysOf(col);
    const other: PadColumn = col === "left" ? "right" : "left";
    return (
      <section className="ob-col" aria-label={`${col === "left" ? "Left" : "Right"} column`}>
        <h2>{col === "left" ? "Left column" : "Right column"}</h2>
        {keys.map((k, i) => {
          const def = getSection(k);
          const hidden = ui.isHidden(k);
          return (
            <article key={k} className={`card ob-section${hidden ? " is-off" : ""}`}>
              <header>
                <label>
                  <input type="checkbox" checked={!hidden} disabled={!def.hideable} onChange={(e) => ui.setHidden(k, !e.target.checked)} />
                  <strong>{def.title}</strong>
                </label>
                <span className="ob-moves">
                  <button type="button" aria-label={`Move ${def.title} up`} disabled={i === 0} onClick={() => ui.move(k, -1, keys)}>
                    ↑
                  </button>
                  <button type="button" aria-label={`Move ${def.title} down`} disabled={i === keys.length - 1} onClick={() => ui.move(k, 1, keys)}>
                    ↓
                  </button>
                  <button type="button" aria-label={`Move ${def.title} to the ${other} column`} onClick={() => ui.moveToColumn(k, other)}>
                    {col === "left" ? "→" : "←"}
                  </button>
                </span>
              </header>
              {templates(k)}
            </article>
          );
        })}
      </section>
    );
  };

  const whole = templates("all");
  return (
    <>
      <div className="ob-intro">
        <p>
          Sections for <strong>{doctor?.specialty || "General"}</strong>. Untick what you do not use, and accept the templates you want to keep.
          {!canSave && " Your clinic plan does not include your own templates."}
          {canSave && !index && " Templates are still loading."}
        </p>
        {everything.length > 0 && (
          <button type="button" className="btn btn-secondary" onClick={() => accept(everything, chosen.length < everything.length)}>
            {chosen.length < everything.length ? `Accept all ${everything.length} templates` : "Clear all"}
          </button>
        )}
      </div>
      <div className="ob-cols">
        {column("left")}
        {column("right")}
      </div>
      {whole && (
        <article className="card ob-section">
          <header>
            <strong>Whole prescription</strong>
          </header>
          {whole}
        </article>
      )}
      <p className="muted small">Templates carry no medicines. Check every line before you use one for a patient. Those you leave out stay in the editor as ready-made.</p>
      <footer className="ob-foot">
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void finish()}>
          {busy ? "Saving…" : chosen.length ? `Finish and add ${chosen.length} template${chosen.length === 1 ? "" : "s"}` : "Finish"}
        </button>
      </footer>
    </>
  );
});

function TemplateRow({ template, on, onChange }: { template: GroupView; on: boolean; onChange: (on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const items = useMemo(() => groupItems(template.content), [template.content]);
  return (
    <li>
      <label>
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
        {template.name}
      </label>
      <button type="button" className="ob-link" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} the items of ${template.name}`} onClick={() => setOpen(!open)}>
        {items.length} item{items.length === 1 ? "" : "s"} {open ? "▴" : "▾"}
      </button>
      {open && (
        <ul className="ob-items">
          {items.map((i) => (
            <li key={i.ref}>{i.text}</li>
          ))}
        </ul>
      )}
    </li>
  );
}
