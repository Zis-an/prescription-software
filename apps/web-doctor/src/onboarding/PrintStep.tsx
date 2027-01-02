import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { getOrgPublicCached } from "../lib/orgControls";
import { useToast } from "../lib/toast";
import { createProfile, listProfiles, updateProfile } from "../print-profiles/api";
import { SheetPreview } from "../print-profiles/components/SheetPreview";
import { builtInConfig, STARTERS } from "../print-profiles/defaults";
import { isShared, pickDefault } from "../print-profiles/pick";
import { samplePayload } from "../print-profiles/sample";
import type { PrintProfile } from "../print-profiles/types";
import { hasDegreesLine, ONBOARDING_PATH, withDegrees } from "./model";

/** Step 2: the profile prescriptions print with, filled from step 1. Kept, changed to another layout, or opened in the full editor. */
export function PrintStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { session } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const chamber = session?.chambers.find((c) => c.id === session.activeChamberId) ?? session?.chambers[0];
  const canEdit = getOrgPublicCached().features.printProfiles !== false && !!chamber;

  /** undefined while loading, null when the chamber has none. */
  const [profile, setProfile] = useState<PrintProfile | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [starter, setStarter] = useState("");
  const [degrees, setDegrees] = useState("");
  const [busy, setBusy] = useState(false);

  const chamberId = chamber?.id;
  useEffect(() => {
    let live = true;
    if (!chamberId) return setProfile(null);
    listProfiles(chamberId)
      .then((list) => live && setProfile(pickDefault(list)))
      .catch(() => {
        if (!live) return;
        setFailed(true);
        setProfile(null);
      });
    return () => {
      live = false;
    };
  }, [chamberId]);

  const paper = chamber?.paperDefault;
  const base = useMemo(() => {
    if (!starter) return profile?.config ?? builtInConfig(paper);
    const cfg = STARTERS.find((s) => s.key === starter)!.build();
    if (profile?.config.signature) cfg.signature = profile.config.signature;
    return cfg;
  }, [starter, profile, paper]);
  const cfg = useMemo(() => ({ ...base, header: { ...base.header, cells: withDegrees(base.header.cells, degrees) } }), [base, degrees]);
  const sample = useMemo(() => samplePayload(session?.doctor, chamber), [session?.doctor, chamber]);
  const changed = !!starter || !!degrees.trim();

  /** The doctor's own profile, with the changes. A shared one is copied first. */
  const save = async (always: boolean): Promise<PrintProfile | null> => {
    if (!canEdit || !chamber) return null;
    const own = profile && !isShared(profile) ? profile : null;
    if (own && !changed) return own;
    if (!own && !changed && !always) return null;
    const saved = own ? await updateProfile(own.id, { config: cfg }) : await createProfile({ chamberId: chamber.id, name: `${chamber.name.slice(0, 72)} profile`, config: cfg, isDefault: true });
    setProfile(saved);
    setStarter("");
    setDegrees("");
    return saved;
  };

  const run = async (always: boolean, then: (p: PrintProfile | null) => void) => {
    setBusy(true);
    try {
      then(await save(always));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save the print profile", "err");
    } finally {
      setBusy(false);
    }
  };

  const locked = !canEdit || failed || busy || profile === undefined;
  return (
    <>
      <div className="ob-print">
        <section className="card ob-card">
          <h2>{profile?.name ?? "Standard layout"}</h2>
          <p className="muted small">Your prescriptions print like this. Keep it, or choose another layout.</p>
          {failed && (
            <p className="ob-error" role="alert">
              Your print profile could not be loaded. You can continue and set it up later in Print profiles.
            </p>
          )}
          {!canEdit && <p className="muted small">Your clinic plan does not allow changing print profiles.</p>}
          {hasDegreesLine(base.header.cells) && (
            <label className="field">
              <span>Your degrees, one line each</span>
              <textarea value={degrees} onChange={(e) => setDegrees(e.target.value)} rows={3} maxLength={400} disabled={locked} placeholder={"MBBS, FCPS (Medicine)\nAssistant Professor, …"} />
            </label>
          )}
          <fieldset className="ob-choices" disabled={locked}>
            <legend>Layout</legend>
            {[{ key: "", label: "Keep this one", hint: profile ? "Your current print profile" : "The standard layout" }, ...STARTERS].map((s) => (
              <label key={s.key} className={starter === s.key ? "is-on" : ""}>
                <input type="radio" name="ob-layout" checked={starter === s.key} onChange={() => setStarter(s.key)} />
                <span>
                  <strong>{s.label}</strong>
                  <small>{s.hint}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={locked}
            onClick={() => void run(true, (p) => p && navigate(`/print-profiles/${p.id}`, { state: { back: { to: `${ONBOARDING_PATH}?step=2`, label: "Setup" } } }))}
          >
            Edit header, fonts and more
          </button>
        </section>
        <section className="ob-paper" aria-label="Preview of a printed prescription" aria-busy={profile === undefined}>
          {profile === undefined ? <p className="muted">Loading…</p> : <SheetPreview cfg={cfg} data={sample} />}
        </section>
      </div>
      <footer className="ob-foot">
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn" disabled={busy || profile === undefined} onClick={() => void run(false, onNext)}>
          {busy ? "Saving…" : changed ? "Save and continue" : "Continue"}
        </button>
      </footer>
    </>
  );
}
