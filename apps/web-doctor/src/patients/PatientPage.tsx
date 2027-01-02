import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { getPatientChart, type ChartPrescription, type PatientChart } from "../api/client";
import { draftStore, refreshDrafts, type Draft } from "../doctorData/drafts";
import { contentFromPast, patientFacts, shortDate } from "../editor/visit/pastVisit";
import { handOff } from "../editor/visit/handoff";
import { editorSpecialty } from "../editor/sections/specialties/doctorSpecialty";
import { useAuth } from "../lib/auth";
import { getOrgPublicCached } from "../lib/orgControls";
import { AttachmentsTab } from "./AttachmentsTab";
import { CertificatesTab } from "./certificates/CertificatesTab";
import { getDental } from "./dental/api";
import { DentalTab } from "./dental/DentalTab";
import { patientCode } from "./patientCode";
import { PatientDetails } from "./PatientDetails";
import { PatientEditDialog } from "./PatientEditDialog";
import { RxTab } from "./RxTab";
import { StickerDialog } from "./sticker/StickerDialog";
import { SummaryTab } from "./SummaryTab";
import { listVaccines } from "./vaccines/api";
import { VaccinesTab } from "./vaccines/VaccinesTab";
import { listLongTerm } from "./longterm/api";
import { isStopped } from "./longterm/log";
import { LongTermTab } from "./longterm/LongTermTab";
import { labRows, timeline, vitalRows, type Entry, type LabRow } from "./timeline";
import "./patients.css";

const TABS = ["prescriptions", "summary", "longterm", "dental", "vaccines", "attachments", "certificates", "labs", "visits"] as const;
type Tab = (typeof TABS)[number];

/** One patient: who they are on the left, their papers and history in tabs on the right. */
export function PatientPage() {
  const { id = "" } = useParams();
  // A new patient id starts a fresh page: no old chart, filter or dialog is kept.
  return <Chart key={id} id={id} />;
}

function Chart({ id }: { id: string }) {
  const { session } = useAuth();
  const navigate = useNavigate();
  const doctorId = session?.doctor?.id || "anon";
  const [chart, setChart] = useState<PatientChart | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  // The open tab is in the address, so a reload or a link keeps it.
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const tab: Tab = TABS.find((t) => t === params.get("tab")) ?? "prescriptions";
  const [files, setFiles] = useState<number | null>(null);
  const [certs, setCerts] = useState<number | null>(null);
  const [vaccines, setVaccines] = useState<number | null>(null);
  useEffect(() => {
    listVaccines(id).then((v) => setVaccines(v.length), () => {}); // The tab itself says what went wrong.
  }, [id]);
  const [longTerm, setLongTerm] = useState<number | null>(null);
  useEffect(() => {
    listLongTerm(id).then((l) => setLongTerm(l.filter((m) => !isStopped(m)).length), () => {}); // The tab itself says what went wrong.
  }, [id]);
  const [dental, setDental] = useState<number | null>(null);
  // Dentists always have the dental tab; others only when they recorded dental work before.
  const dentist = editorSpecialty(session?.doctor?.specialty) === "dental";
  const dentalOpen = getOrgPublicCached().features.dentalChart !== false;
  useEffect(() => {
    if (!dentalOpen) return;
    getDental(id).then(
      (d) => setDental(d.work.filter((w) => w.status !== "cancelled").length || (d.work.length + d.payments.length ? 0 : null)),
      () => {}, // The tab itself says what went wrong.
    );
  }, [id, dentalOpen]);
  const [editing, setEditing] = useState(false);
  const [sticker, setSticker] = useState(false);

  const load = useCallback(() => {
    setError("");
    getPatientChart(id)
      .then(setChart)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load this patient"));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const store = draftStore(doctorId);
    const show = () => setDraft(store.forPatient(id)[0] ?? null);
    void store.ready().then(show);
    void refreshDrafts(doctorId);
    return store.watch(show);
  }, [doctorId, id]);

  const days = useMemo(() => (chart && (tab === "labs" || tab === "visits") ? timeline(chart, tab === "labs" ? "labs" : "visit") : []), [chart, tab]);
  const labCount = useMemo(() => (chart ? labRows(chart).length : 0), [chart]);

  if (!chart) {
    return (
      <div className="pt">
        <BackLink />
        {error ? (
          <p className="pt-error" role="alert">
            {error}{" "}
            <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
              Try again
            </button>
          </p>
        ) : (
          <p className="pt-muted">Loading…</p>
        )}
      </div>
    );
  }

  const p = chart.patient;
  const write = (repeat: ChartPrescription | null) => {
    handOff({ patient: p, repeat: repeat ? contentFromPast(repeat, undefined, p.id) : null });
    navigate("/rx-editor");
  };

  const tabs: Array<[Tab, string, number | null]> = [
    ["prescriptions", "Prescriptions", chart.prescriptions.length],
    ["summary", "Summary", null],
    ["longterm", "Long-term medicines", longTerm],
    ...(dentalOpen && (dentist || dental != null || tab === "dental") ? [["dental", "Dental work & dues", dental] as [Tab, string, number | null]] : []),
    ["vaccines", "Immunisation", vaccines],
    ["attachments", "Attachments", files],
    ["certificates", "Certificates", certs],
    ["labs", "Lab results", labCount],
    ["visits", "Visits", chart.visits.length],
  ];

  return (
    <div className="pt">
      <BackLink />
      <header className="pt-card pt-banner">
        <span className="pt-avatar" aria-hidden="true">
          {p.name.trim().charAt(0).toUpperCase() || "?"}
        </span>
        <div className="pt-banner-main">
          <h1>{p.name}</h1>
          <p>
            {[patientCode(p.patientNo), patientFacts(p), p.phone].filter(Boolean).join(" · ") || "No age, sex or mobile recorded"}{" "}
            {p.chamberId && <span className="chamber-tag">{session?.chambers.find((c) => c.id === p.chamberId)?.name ?? "Another chamber"}</span>}
          </p>
          {(p.referredBy?.length ?? 0) > 0 && <p className="pt-ref">Referred by {p.referredBy!.join(", ")}</p>}
          {p.allergies.length > 0 && <span className="pt-allergy">Allergic to {p.allergies.join(", ")}</span>}
        </div>
        <button type="button" className="btn btn-secondary" title="Patient label with barcode" onClick={() => setSticker(true)}>
          Sticker
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
          Edit
        </button>
        <button type="button" className="btn" onClick={() => write(null)}>
          Write prescription
        </button>
      </header>

      {draft && (
        <p className="pt-draft">
          An unsaved prescription from {shortDate(draft.savedAt)} is kept as a draft.
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              handOff({ patient: p, repeat: null, draft: true });
              navigate("/rx-editor");
            }}
          >
            Open it
          </button>
        </p>
      )}

      <div className="pt-cols">
        <PatientDetails chart={chart} />
        <section className="pt-card pt-history" aria-label="History">
          <div className="pt-tabs" role="group" aria-label="Show">
            {tabs.map(([key, label, n]) => (
              <button key={key} type="button" aria-pressed={tab === key} className={tab === key ? "is-on" : ""} onClick={() => setParams({ tab: key }, { replace: true, state: location.state })}>
                {label}
                {n != null && <span>{n}</span>}
              </button>
            ))}
          </div>
          {tab === "prescriptions" && <RxTab chart={chart} doctorId={doctorId} onFollowUp={write} />}
          {tab === "summary" && <SummaryTab chart={chart} />}
          {tab === "longterm" && <LongTermTab chart={chart} doctorId={doctorId} onCount={setLongTerm} />}
          {tab === "dental" && dentalOpen && <DentalTab chart={chart} doctorId={doctorId} onCount={setDental} />}
          {tab === "vaccines" && <VaccinesTab chart={chart} doctorId={doctorId} onCount={setVaccines} onEditPatient={() => setEditing(true)} />}
          {tab === "attachments" && <AttachmentsTab patientId={id} onCount={setFiles} />}
          {tab === "certificates" && <CertificatesTab chart={chart} doctorId={doctorId} onCount={setCerts} />}
          {(tab === "labs" || tab === "visits") && days.length === 0 && <p className="pt-empty">Nothing recorded yet.</p>}
          {days.map(({ day, entries }) => (
            <section key={day} className="pt-day">
              <h2>{shortDate(`${day}T00:00:00`)}</h2>
              {entries.map((e) => (
                <EntryCard key={e.id} entry={e} />
              ))}
            </section>
          ))}
        </section>
      </div>

      {sticker && <StickerDialog patient={p} onClose={() => setSticker(false)} />}
      {editing && (
        <PatientEditDialog
          patient={p}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function BackLink() {
  const navigate = useNavigate();
  const fromList = (useLocation().state as { fromList?: boolean } | null)?.fromList;
  return (
    <Link
      to="/patients"
      className="pt-back"
      onClick={(e) => {
        // Going back keeps the list's search.
        if (fromList && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          navigate(-1);
        }
      }}
    >
      ← Patients
    </Link>
  );
}

const VISIT_STATUS: Record<string, string> = { waiting: "Waiting", current: "With doctor", done: "Seen", skipped: "Skipped" };

function EntryCard({ entry: e }: { entry: Entry }) {
  if (e.kind === "labs") {
    return (
      <div className="pt-entry">
        <span className="pt-kind is-lab">Lab results</span>
        <Labs rows={e.labs} />
      </div>
    );
  }
  if (e.kind !== "visit") return null;
  const v = e.visit;
  const vitals = vitalRows(v.vitals);
  return (
      <div className="pt-entry">
        <div className="pt-entry-head">
          <span className="pt-kind is-visit">Visit</span>
          <span>
            Serial {v.serial} · {VISIT_STATUS[v.status] ?? v.status}
            {v.feeBdt != null && ` · ${v.feeBdt} Tk`}
          </span>
          <small className="pt-where">{v.chamber?.name}</small>
        </div>
        {vitals.length > 0 && <p className="pt-muted">{vitals.map((x) => `${x.label} ${x.value}`).join(" · ")}</p>}
      </div>
  );
}

const FLAGS: Record<LabRow["flag"], string> = { high: "High", low: "Low", critical: "Critical", "": "" };

const Labs = ({ rows }: { rows: LabRow[] }) => (
  <ul className="pt-labs">
    {rows.map((l) => (
      <li key={l.id}>
        <span>{l.name}</span>
        <strong>
          {l.value} {l.unit}
        </strong>
        {l.flag && <span className={`pt-flag is-${l.flag}`}>{FLAGS[l.flag]}</span>}
        <small>{[l.note, l.fromPrescription ? "from prescription" : ""].filter(Boolean).join(" · ")}</small>
      </li>
    ))}
  </ul>
);
