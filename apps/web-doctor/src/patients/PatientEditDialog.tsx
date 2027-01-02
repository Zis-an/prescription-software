import { useState, type FormEvent } from "react";
import { updatePatient } from "../api/client";
import type { Patient } from "../api/types";
import { Modal } from "../editor/visit/Modal";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import { AGE_HELP, AgeInput, ageFields, ageInput } from "./AgeInput";
import { ReferrerInput, rememberReferrers } from "./ReferrerInput";
import { splitList } from "./timeline";

const RELATIONS = ["Father", "Mother", "Husband", "Wife", "Son", "Daughter", "Brother", "Sister", "Guardian"];
const CONTACT = ["kinName", "kinRelation", "kinPhone", "occupation", "email", "nationalId"] as const;
const PHONE = /^\+?[0-9 -]{6,16}$/;
const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

/** Edits the patient's record. Only fields that were changed are sent. */
export function PatientEditDialog({ patient: p, onClose, onSaved }: { patient: Patient; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const { session } = useAuth();
  const chambers = session?.chambers ?? [];
  const [referredBy, setReferredBy] = useState(p.referredBy ?? []);
  const [start] = useState({
    chamberId: p.chamberId ?? "",
    name: p.name,
    phone: p.phone,
    age: ageInput(p),
    sex: p.sex.toLowerCase(),
    weightKg: p.weightKg ? String(p.weightKg) : "",
    heightCm: p.heightCm ? String(p.heightCm) : "",
    bloodGroup: p.bloodGroup,
    address: p.address,
    kinName: p.kinName ?? "",
    kinRelation: p.kinRelation ?? "",
    kinPhone: p.kinPhone ?? "",
    occupation: p.occupation ?? "",
    email: p.email ?? "",
    nationalId: p.nationalId ?? "",
    allergies: p.allergies.join(", "),
    conditions: p.conditions.join(", "),
    chronicMeds: p.chronicMeds.join(", "),
  });
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  type Key = keyof typeof start;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const num = (k: Key, max: number) => {
      const v = f[k].trim();
      if (!v) return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
    };
    const age = ageFields(f.age);
    const weight = num("weightKg", 400);
    const height = num("heightCm", 260);
    if (!f.name.trim()) return setError("Write the patient's name.");
    // Only what was changed is checked: an older stored value must not block other edits.
    if (f.phone !== start.phone && f.phone.trim() && !PHONE.test(f.phone.trim())) return setError("Mobile number should be digits only, e.g. 01711000000.");
    if (f.kinPhone !== start.kinPhone && f.kinPhone.trim() && !PHONE.test(f.kinPhone.trim())) return setError("The contact's mobile number should be digits only, e.g. 01711000000.");
    if (f.email !== start.email && f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError("The email address is not complete.");
    // A card number is 10 or 17 digits, an old one 13; other papers (birth certificate) have 17.
    if (f.nationalId !== start.nationalId && f.nationalId.trim() && !/^(\d{10}|\d{13}|\d{17})$/.test(f.nationalId.replace(/[\s-]/g, ""))) return setError("A national ID or birth certificate number has 10, 13 or 17 digits.");
    if (!age && f.age !== start.age) return setError(AGE_HELP);
    if (weight === undefined && f.weightKg !== start.weightKg) return setError("Weight should be a number in kg.");
    if (height === undefined && f.heightCm !== start.heightCm) return setError("Height should be a number in cm.");

    const all = {
      name: f.name.trim(),
      phone: f.phone.trim(),
      sex: f.sex,
      weightKg: weight,
      heightCm: height,
      bloodGroup: f.bloodGroup,
      address: f.address.trim(),
      ...Object.fromEntries(CONTACT.map((k) => [k, k === "nationalId" ? f[k].replace(/[\s-]/g, "") : f[k].trim()])),
      allergies: splitList(f.allergies),
      conditions: splitList(f.conditions),
      chronicMeds: splitList(f.chronicMeds),
    };
    const changed: Record<string, unknown> = Object.fromEntries(Object.entries(all).filter(([k]) => f[k as Key] !== start[k as Key]));
    if (age && f.age !== start.age) Object.assign(changed, age.birthDate ? age : { birthDate: null });
    if (f.chamberId !== start.chamberId) changed.chamberId = f.chamberId || null;
    if (referredBy.join("\n") !== (p.referredBy ?? []).join("\n")) changed.referredBy = referredBy;
    if (!Object.keys(changed).length) return onClose();
    setBusy(true);
    setError("");
    try {
      await updatePatient(p.id, changed);
      rememberReferrers(referredBy);
      toast("Patient updated", "ok");
      onSaved();
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Could not save");
      setBusy(false);
    }
  };

  const text = (key: Key, label: string, extra: { placeholder?: string; inputMode?: "numeric" | "decimal" | "tel"; autoFocus?: boolean } = {}) => (
    <label className="field">
      <span>{label}</span>
      <input value={f[key]} autoComplete="off" {...extra} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
    </label>
  );
  const select = (key: Key, label: string, options: string[]) => (
    <label className="field">
      <span>{label}</span>
      <select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        <option value="">Not recorded</option>
        {/* A stored value outside the list is kept, not lost. */}
        {[...new Set([...options, start[key]])].filter(Boolean).map((o) => (
          <option key={o} value={o}>
            {key === "sex" ? o.charAt(0).toUpperCase() + o.slice(1) : o}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <Modal
      title="Edit patient"
      onClose={onClose}
      dismissable={!busy}
      footer={
        <>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="pt-edit" className="btn" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <form id="pt-edit" className="pt-form" onSubmit={(e) => void submit(e)}>
        <div className="is-wide">{text("name", "Name *", { autoFocus: true })}</div>
        {text("phone", "Mobile", { inputMode: "tel" })}
        <label className="field">
          <span>Age or date of birth</span>
          <AgeInput value={f.age} onChange={(age) => setF({ ...f, age })} />
        </label>
        {select("sex", "Sex", ["male", "female", "other"])}
        {select("bloodGroup", "Blood group", BLOOD)}
        {text("weightKg", "Weight (kg)", { inputMode: "decimal" })}
        {text("heightCm", "Height (cm)", { inputMode: "decimal" })}
        <div className="is-wide">{text("address", "Address")}</div>
        <details className="is-wide pt-identity" open={CONTACT.some((k) => start[k])}>
          <summary>
            Contact person &amp; identity <small>Guardian, occupation, email, national ID. Optional.</small>
          </summary>
          <div className="pt-form">
            {text("kinName", "Contact person")}
            <label className="field">
              <span>Relation to the patient</span>
              <input value={f.kinRelation} autoComplete="off" list="pt-relations" placeholder="Father, wife, guardian…" onChange={(e) => setF({ ...f, kinRelation: e.target.value })} />
              <datalist id="pt-relations">
                {RELATIONS.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </label>
            {text("kinPhone", "Contact's mobile", { inputMode: "tel" })}
            {text("occupation", "Occupation")}
            {text("email", "Email")}
            {text("nationalId", "National ID or birth certificate", { inputMode: "numeric" })}
          </div>
        </details>
        <div className="is-wide field">
          <label htmlFor="pt-ref">
            <span>Referred by</span>
          </label>
          <ReferrerInput id="pt-ref" value={referredBy} onChange={setReferredBy} />
        </div>
        <label className="field">
          <span>Chamber</span>
          <select value={f.chamberId} onChange={(e) => setF({ ...f, chamberId: e.target.value })}>
            <option value="">Not set</option>
            {/* A chamber this doctor no longer has is kept, not lost. */}
            {start.chamberId && !chambers.some((c) => c.id === start.chamberId) && <option value={start.chamberId}>Another chamber</option>}
            {chambers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="is-wide">{text("allergies", "Allergies", { placeholder: "Separate with commas" })}</div>
        <div className="is-wide">{text("conditions", "Conditions", { placeholder: "Separate with commas" })}</div>
        <div className="is-wide">{text("chronicMeds", "Regular medicines", { placeholder: "Separate with commas" })}</div>
        {error && (
          <p className="pt-error is-wide" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
