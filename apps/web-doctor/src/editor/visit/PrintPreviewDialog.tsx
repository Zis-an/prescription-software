import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState } from "react";
import { listProfiles } from "../../print-profiles/api";
import { SheetPreview } from "../../print-profiles/components/SheetPreview";
import { normalTweaks, printedSections, tweakedConfig, type PrintTweaks } from "../../print-profiles/once";
import type { SheetData } from "../../print-profiles/render";
import type { PrintProfile, PrintProfileConfig } from "../../print-profiles/types";
import { useEditor } from "../store/context";
import { profileConfig, useChamber, useVisitActions } from "./actions";
import { Modal } from "./Modal";

/**
 * The prescription exactly as it will print, with the chamber's default print
 * profile. The options beside it change this printing only: they are gone
 * when the dialog closes.
 */
export const PrintPreviewDialog = observer(function PrintPreviewDialog() {
  const { visit, doc } = useEditor();
  const { chamberId, chamber } = useChamber();
  const paper = chamber?.paperDefault;
  const forChamber = visit.chamberId || chamberId;
  const { sheet, saveAndPrint, savePdf, isSavedNow } = useVisitActions();
  const [cfg, setCfg] = useState<PrintProfileConfig | null>(null);
  const [tweaks, setTweaks] = useState<PrintTweaks | null>(null);
  const [options, setOptions] = useState(visit.dialog === "printOptions");
  const savedNow = isSavedNow();
  const busy = visit.busy !== null;
  // Recompute when the content changes; the dialog is open over a frozen editor anyway.
  const data = useMemo(() => sheet(savedNow ? visit.saved : null), [sheet, savedNow, visit.saved, doc.content]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (c: PrintProfileConfig) => {
    setCfg(c);
    setTweaks(normalTweaks(c));
  };
  useEffect(() => {
    let live = true;
    void profileConfig(forChamber, paper).then((c) => live && pick(c));
    return () => {
      live = false;
    };
  }, [forChamber, paper]);

  const shown = useMemo(() => (cfg && tweaks ? tweakedConfig(cfg, tweaks) : null), [cfg, tweaks]);
  const choice = cfg && tweaks ? { cfg, tweaks } : undefined;
  const changed = !!cfg && JSON.stringify(tweaks) !== JSON.stringify(normalTweaks(cfg));

  // The editor leaves Ctrl+Enter to this dialog: what prints is what is shown here.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== "Enter") return;
      e.preventDefault();
      // The editor's own Ctrl+Enter would print once more, without these options.
      e.stopImmediatePropagation();
      if (!busy && choice) void saveAndPrint(choice);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  return (
    <Modal
      title={options ? "Print options" : "Print preview"}
      wide
      className={options ? "has-options" : ""}
      onClose={visit.close}
      actions={
        <button type="button" className={`rxe-btn rxe-gear${options ? " is-on" : ""}`} aria-expanded={options} onClick={() => setOptions(!options)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="6.5" />
            <circle cx="12" cy="12" r="2" />
            <path d="M12 2v3.500M12 18.500V22M2 12h3.500M18.500 12H22M4.900 4.900l2.500 2.500M16.600 16.600l2.500 2.500M19.100 4.900l-2.500 2.500M7.400 16.600l-2.500 2.500" />
          </svg>
          Options
        </button>
      }
      footer={
        <>
          <span className="rxe-muted">
            {savedNow ? `Saved, verify code ${visit.saved?.verifyCode ?? "—"}` : "Not saved yet: the verify code and QR are added when you save."}
          </span>
          <button type="button" className="rxe-btn" onClick={visit.close}>
            Back to editing
          </button>
          <button type="button" className="rxe-btn" disabled={busy || !choice} onClick={() => void savePdf(choice)}>
            {visit.busy === "pdf" ? "Making the PDF…" : "Save as PDF"}
          </button>
          <button type="button" className="rxe-btn is-primary" disabled={busy || !choice} onClick={() => void saveAndPrint(choice)}>
            {visit.busy === "save" ? "Saving…" : savedNow ? "Print" : "Save & Print"}
          </button>
        </>
      }
    >
      <div className="rxe-print">
        {options && cfg && tweaks && (
          <PrintOptions chamberId={forChamber} cfg={cfg} data={data} tweaks={tweaks} changed={changed} onChange={setTweaks} onProfile={pick} />
        )}
        <div className="rxe-preview-sheet">
          {shown && tweaks ? <SheetPreview cfg={shown} data={data} asPrinted once={tweaks.once} /> : <p className="rxe-muted">Loading print layout…</p>}
        </div>
      </div>
    </Modal>
  );
});

function PrintOptions({
  chamberId,
  cfg,
  data,
  tweaks,
  changed,
  onChange,
  onProfile,
}: {
  chamberId: string | null;
  cfg: PrintProfileConfig;
  data: SheetData;
  tweaks: PrintTweaks;
  changed: boolean;
  onChange: (t: PrintTweaks) => void;
  onProfile: (c: PrintProfileConfig) => void;
}) {
  const [profiles, setProfiles] = useState<PrintProfile[]>([]);
  const [profileId, setProfileId] = useState("");
  useEffect(() => {
    if (!chamberId) return;
    let live = true;
    // Offline there is only the one kept on this computer.
    void listProfiles(chamberId).then((l) => live && setProfiles(l), () => undefined);
    return () => {
      live = false;
    };
  }, [chamberId]);

  const columns = useMemo(() => printedSections(cfg, data), [cfg, data]);
  const { once } = tweaks;
  const set = (p: Partial<PrintTweaks["once"]>) => onChange({ ...tweaks, once: { ...once, ...p } });
  const show = (ids: string[], on: boolean) => set({ hidden: on ? once.hidden.filter((h) => !ids.includes(h)) : [...new Set([...once.hidden, ...ids])] });
  const pad = cfg.page.mode === "pad";
  const names = columns.length === 2 ? ["Left column", "Right column"] : ["Sections"];
  // The profile in use is the default until another is picked.
  const current = profileId || profiles.find((p) => JSON.stringify(p.config) === JSON.stringify(cfg))?.id || "";

  return (
    <div className="rxe-popts">
      <p className="rxe-popts-note">For this printing only. Your print profile stays as it is.</p>

      <fieldset>
        <legend>Page</legend>
        {cfg.header.enabled && <Tick label="Header" checked={once.header} onChange={(header) => set({ header })} />}
        {cfg.patient.enabled && <Tick label="Patient details" checked={once.patient} onChange={(patient) => set({ patient })} />}
        {cfg.footer.enabled && <Tick label="Footer" checked={once.footer} onChange={(footer) => set({ footer })} />}
        {pad && <p className="rxe-hint">Your pad has its header and footer already. Tick them to print on blank paper.</p>}
      </fieldset>

      {columns.map((list, i) => {
        if (!list.length) return null;
        const ids = list.map((s) => s.id);
        const off = ids.filter((id) => once.hidden.includes(id)).length;
        return (
          <fieldset key={i}>
            <legend>{names[i]}</legend>
            {list.length > 1 && <Tick label="All" strong checked={off === 0} mixed={off > 0 && off < ids.length} onChange={(on) => show(ids, on)} />}
            {list.map((s) => (
              <Tick key={s.id} label={s.title} checked={!once.hidden.includes(s.id)} onChange={(on) => show([s.id], on)} />
            ))}
          </fieldset>
        );
      })}

      <fieldset>
        <legend>Paper</legend>
        <Tick label="Keep the space of parts left out" checked={once.keepSpace} onChange={(keepSpace) => set({ keepSpace })} />
        <p className="rxe-hint">To print again on the same sheet: everything stays in its place.</p>
        {columns.length === 2 && <Tick label="Line between the columns" checked={tweaks.divider ?? cfg.body.divider} onChange={(on) => onChange({ ...tweaks, divider: on === cfg.body.divider ? null : on })} />}
        <label className="rxe-popts-select">
          Paper size
          <select className="rxe-input" value={tweaks.paper ?? ""} onChange={(e) => onChange({ ...tweaks, paper: (e.target.value || null) as PrintTweaks["paper"] })}>
            <option value="">{cfg.page.paper === "custom" ? "Own size" : cfg.page.paper} (print profile)</option>
            {(["A4", "A5"] as const).filter((p) => p !== cfg.page.paper).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        {profiles.length > 1 && (
          <label className="rxe-popts-select">
            Print profile
            <select
              className="rxe-input"
              value={current}
              onChange={(e) => {
                const p = profiles.find((x) => x.id === e.target.value);
                if (!p) return;
                setProfileId(p.id);
                onProfile(p.config);
              }}
            >
              {!current && <option value="">Built-in</option>}
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>

      <button type="button" className="rxe-btn" disabled={!changed} onClick={() => onChange(normalTweaks(cfg))}>
        Print everything again
      </button>
    </div>
  );
}

function Tick({ label, checked, mixed = false, strong = false, onChange }: { label: string; checked: boolean; mixed?: boolean; strong?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={`rxe-check${strong ? " is-strong" : ""}`}>
      <input
        type="checkbox"
        checked={checked}
        ref={(el) => {
          if (el) el.indeterminate = mixed;
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
