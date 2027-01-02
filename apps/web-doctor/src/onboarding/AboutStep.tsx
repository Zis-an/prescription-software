import { useEffect, useState, type FormEvent } from "react";
import { createChamber, getClinicName, updateChamber, updateMyProfile, type CreateChamberBody } from "../api/client";
import { specialtyFamily } from "../catalog/specialtyFamily";
import { useAuth } from "../lib/auth";
import { getOrgPublicCached } from "../lib/orgControls";
import { useToast } from "../lib/toast";
import { chamberName, chosenSpecialty, SPECIALTIES, taka } from "./model";

const OTHER = "__other";

/** Step 1: who the doctor is, and the chamber they work in. Only what changed is saved. */
export function AboutStep({ onNext }: { onNext: () => void }) {
  const { session, refresh, setChamber } = useAuth();
  const { toast } = useToast();
  const doctor = session?.doctor;
  const chamber = session?.chambers.find((c) => c.id === session.activeChamberId) ?? session?.chambers[0];
  const canEditChamber = getOrgPublicCached().features.chambers !== false;

  const [name, setName] = useState(doctor?.name ?? "");
  const stored = chosenSpecialty(doctor?.specialty);
  const listed = SPECIALTIES.find((s) => s.toLowerCase() === stored.toLowerCase());
  const [choice, setChoice] = useState<string>(listed ?? (stored ? OTHER : ""));
  const [typed, setTyped] = useState(listed ? "" : stored);
  const specialty = (choice === OTHER ? typed : choice).trim();

  const [place, setPlace] = useState(() => ({
    name: chamberName(chamber?.name ?? "", ""),
    address: chamber?.address ?? "",
    phone: chamber?.phone ?? "",
    hours: chamber?.hours ?? "",
    fee: chamber?.feeBdt ? String(chamber.feeBdt) : "",
    followup: chamber?.feeFollowupBdt != null ? String(chamber.feeFollowupBdt) : "",
  }));
  const set = (key: keyof typeof place) => (e: { target: { value: string } }) => setPlace((p) => ({ ...p, [key]: e.target.value }));
  const [busy, setBusy] = useState(false);

  // A chamber that has no name of its own yet starts with the clinic's.
  useEffect(() => {
    let live = true;
    void getClinicName()
      .then((clinic) => live && setPlace((p) => (p.name ? p : { ...p, name: clinic.name })))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const saveChamber = async () => {
    if (!canEditChamber) return;
    const body: CreateChamberBody = { name: place.name.trim() };
    for (const key of ["address", "phone", "hours"] as const) if (place[key].trim() !== (chamber?.[key] ?? "")) body[key] = place[key].trim();
    const fee = taka(place.fee);
    if (fee !== null && fee !== (chamber?.feeBdt ?? 0)) body.feeBdt = fee;
    const followup = taka(place.followup);
    if (followup !== (chamber?.feeFollowupBdt ?? null)) body.feeFollowupBdt = followup;
    if (!chamber) {
      const made = await createChamber(body);
      await refresh();
      setChamber(made.id);
    } else if (Object.keys(body).length > 1 || body.name !== chamber.name) {
      await updateChamber(chamber.id, body);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if ([place.fee, place.followup].some((f) => f.trim() && taka(f) === null)) {
      toast("Write the fees in whole taka, numbers only", "err");
      return;
    }
    setBusy(true);
    try {
      if (name.trim() !== doctor?.name || specialty !== doctor?.specialty) await updateMyProfile({ fullName: name.trim(), specialty });
      await saveChamber();
      await refresh();
      onNext();
    } catch (ex) {
      toast(ex instanceof Error ? ex.message : "Could not save. Check the connection and try again.", "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
      <section className="card ob-card">
        <h2>About you</h2>
        <div className="ob-grid">
          <label className="field">
            <span>Full name *</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} autoComplete="name" />
          </label>
          <label className="field">
            <span>Specialty *</span>
            <select value={choice} onChange={(e) => setChoice(e.target.value)} required>
              <option value="">Choose…</option>
              {SPECIALTIES.map((s) => (
                <option key={s}>{s}</option>
              ))}
              <option value={OTHER}>Other…</option>
            </select>
          </label>
          {choice === OTHER && (
            <label className="field">
              <span>Write your specialty *</span>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} required maxLength={80} autoFocus={!stored} />
            </label>
          )}
        </div>
        <p className="muted small">
          {choice === OTHER && specialty && !specialtyFamily(specialty)
            ? "We have no list for this specialty yet, so you will see the general sections and templates."
            : "Your sections, suggestions and templates follow your specialty."}
        </p>
      </section>

      <section className="card ob-card">
        <h2>Your chamber</h2>
        <p className="muted small">
          {canEditChamber ? "Printed on your prescriptions, and shared with everyone who works in this chamber." : "Your clinic plan does not allow changing the chamber here."}
        </p>
        <fieldset className="ob-grid" disabled={!canEditChamber}>
          <label className="field">
            <span>Chamber name *</span>
            <input value={place.name} onChange={set("name")} required placeholder="e.g. Green Life Chamber" />
          </label>
          <label className="field">
            <span>Phone</span>
            <input value={place.phone} onChange={set("phone")} inputMode="tel" />
          </label>
          <label className="field ob-wide">
            <span>Address</span>
            <input value={place.address} onChange={set("address")} />
          </label>
          <label className="field ob-wide">
            <span>Visiting hours</span>
            <input value={place.hours} onChange={set("hours")} placeholder="e.g. Sat to Thu, 5 pm to 9 pm" />
          </label>
          <label className="field">
            <span>New patient fee (BDT)</span>
            <input value={place.fee} onChange={set("fee")} inputMode="numeric" placeholder="e.g. 800" />
          </label>
          <label className="field">
            <span>Follow-up fee (BDT)</span>
            <input value={place.followup} onChange={set("followup")} inputMode="numeric" placeholder="Empty: same as new patient" />
          </label>
        </fieldset>
      </section>

      <footer className="ob-foot">
        <span />
        <button type="submit" className="btn" disabled={busy}>
          {busy ? "Saving…" : "Save and continue"}
        </button>
      </footer>
    </form>
  );
}
