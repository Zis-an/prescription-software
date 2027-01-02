import { ageText } from "../../../shared/age.mjs";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { deletePatient, getPatientByCode, listMyPatients, type MyPatient } from "../api/client";
import { addDays, clinicToday, dayText, isDay, monthOf } from "../appointments/days";
import { DateRangePicker } from "../components/DateRangePicker";
import { useAuth } from "../lib/auth";
import { useDialog } from "../lib/dialog";
import { useT } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { ScanButton } from "../scan/ScanButton";
import { ExportDialog } from "./ExportDialog";
import { readFilter } from "./finder";
import { FinderPanel } from "./FinderPanel";
import { isPatientBarcode, patientCode } from "./patientCode";
import { onSignal } from "../lib/realtime";
import "./patients.css";

const TAKE = 25;

/** "9 y · F · 18 kg", beside the name. */
const facts = (p: MyPatient) => [ageText(p), p.sex && p.sex[0].toUpperCase(), p.weightKg && `${p.weightKg} kg`].filter(Boolean).join(" · ");

/** A Bangladesh mobile without its country code, as it is dialled. */
const localPhone = (phone: string) => phone.replace(/^\+?88(?=01\d{9}$)/, "");

/** The created days in the address, if they are real ones. */
function createdOf(params: URLSearchParams): { from: string; to: string } | null {
  const from = params.get("from");
  const to = params.get("to");
  return isDay(from) && isDay(to) && from <= to ? { from, to } : null;
}

/** The doctor's own patients, last seen first. The search, the created days and the finder are kept in the address, so Back returns to them. */
export function PatientsPage() {
  const tr = useT();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [created, setCreated] = useState(() => createdOf(params));
  const [finder, setFinder] = useState(() => readFilter(params.get("f")));
  const [exporting, setExporting] = useState(false);
  const [finding, setFinding] = useState(!!finder);
  const finderKey = finder ? JSON.stringify(finder) : "";
  const today = clinicToday();
  const filter = (next: typeof created) => {
    setCreated(next);
    setPage(1);
  };
  const [rows, setRows] = useState<MyPatient[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const query = q.trim();
  const [changed, setChanged] = useState(false);

  // Page 1 reloads quietly. Further down, a reload would lose the doctor's place, so it is offered.
  useEffect(() => onSignal(["patients"], () => (page === 1 ? setAttempt((n) => n + 1) : setChanged(true))), [page]);

  // Page 1 starts the list again; later pages are added to it.
  useEffect(() => {
    let live = true;
    setLoading(true);
    if (page === 1) setChanged(false);
    const t = window.setTimeout(() => {
      if (page === 1) setParams({ ...(query ? { q: query } : {}), ...created, ...(finderKey ? { f: finderKey } : {}) }, { replace: true });
      listMyPatients(query, { page, take: TAKE, created, finder })
        .then((res) => {
          if (!live) return;
          setRows((old) => (page === 1 ? res.items : [...old, ...res.items.filter((p) => !old.some((o) => o.id === p.id))]));
          setTotal(res.total);
          setMore(res.page < res.pageCount);
          setError("");
        })
        .catch((e) => {
          if (!live) return;
          if (page === 1) {
            setRows([]);
            setTotal(0);
            setMore(false);
          }
          setError(e instanceof Error ? e.message : "Could not load patients");
        })
        .finally(() => live && setLoading(false));
    }, (query || finderKey) && page === 1 ? 250 : 0);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [query, created?.from, created?.to, finderKey, page, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const { session } = useAuth();
  const chamberName = (id: string) => session?.chambers.find((c) => c.id === id)?.name ?? "Another chamber";
  const { confirm } = useDialog();
  const { toast } = useToast();
  const [deleting, setDeleting] = useState("");

  const remove = async (p: MyPatient) => {
    const ok = await confirm(
      `${p.name} will be removed from the patient list for every doctor who shares this patient, and any upcoming appointments will be cancelled. Prescriptions and payments are kept.`,
      { title: "Delete patient", confirmText: "Delete", danger: true, focusCancel: true },
    );
    if (!ok) return;
    setDeleting(p.id);
    try {
      await deletePatient(p.id);
      setRows((old) => old.filter((o) => o.id !== p.id));
      // Later patients moved up one place: read this page again so none is missed.
      setAttempt((n) => n + 1);
      toast(`${p.name} deleted`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete this patient", "err");
    } finally {
      setDeleting("");
    }
  };

  const open = (id: string) => navigate(`/patients/${id}`, { state: { fromList: true } });

  // A USB scanner types the code and presses Enter.
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!isPatientBarcode(query)) return;
    getPatientByCode(query)
      .then((p) => open(p.id))
      .catch((ex) => setError(ex instanceof Error ? ex.message : "Could not find this patient"));
  };

  return (
    <div className="pt pt-list-page">
      <header className="pt-head">
        <h1>
          {tr("navPatients")} {total > 0 && <span className="pt-muted">{total}</span>}
        </h1>
        <form className="pt-find" role="search" onSubmit={submit}>
          <DateRangePicker
            label="Created"
            value={created}
            today={today}
            max={today}
            presets={[
              ["Today", today, today],
              ["Yesterday", addDays(today, -1), addDays(today, -1)],
              ["Last 7 days", addDays(today, -6), today],
              ["This month", monthOf(today)[0], today],
            ]}
            onChange={(from, to) => filter({ from, to })}
            onClear={() => filter(null)}
          />
          <input
            className="pt-search"
            type="search"
            autoFocus
            value={q}
            placeholder="Name, mobile or patient ID"
            aria-label="Search patients by name, mobile or patient ID"
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={finding}
            title="Research your patients: by diagnosis, medicine, test result, age, last visit…"
            onClick={() => {
              setFinding(!finding);
              // Closing it shows all patients again: no filter works unseen.
              if (finding) {
                setFinder(null);
                setPage(1);
              }
            }}
          >
            {finding ? "Close finder" : "Patient finder"}
          </button>
          <button type="button" className="btn btn-secondary" disabled={loading || rows.length === 0} title="Export this list for Excel" onClick={() => setExporting(true)}>
            Export
          </button>
          <ScanButton onPatient={(p) => open(p.id)} />
        </form>
      </header>

      {finding && (
        <FinderPanel
          value={finder}
          chambers={session?.chambers ?? []}
          onChange={(f) => {
            setFinder(f);
            setPage(1);
          }}
        />
      )}

      {exporting && <ExportDialog total={total} ask={{ q: query, created, finder }} onClose={() => setExporting(false)} />}

      {error && (
        <p className="pt-error" role="alert">
          {error}{" "}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}

      {changed && (
        <p className="pt-muted" role="status">
          The list has changed.{" "}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPage(1)}>
            Refresh
          </button>
        </p>
      )}

      {rows.length > 0 && (
        <div className="pt-card">
          <table className="pt-table">
            <thead>
              <tr>
                <th>Patient</th>
                <th>Contact</th>
                <th>Last visit</th>
                <th>Follow-up</th>
                <th>Chamber</th>
                <th>Created</th>
                <th aria-label="Delete" />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const refs = p.referredBy?.join(", ") || "";
                const dx = p.lastDiagnosis.split("\n")[0];
                return (
                  <tr key={p.id}>
                    <td className="pt-who">
                      <Link to={`/patients/${p.id}`} state={{ fromList: true }} className="pt-name">
                        {p.name}
                      </Link>
                      <span className="pt-facts">{facts(p)}</span>
                      {p.address && (
                        <small className="pt-address" title={p.address}>
                          {p.address}
                        </small>
                      )}
                    </td>
                    <td className="pt-contact">
                      {p.phone ? localPhone(p.phone) : <span className="pt-muted">No mobile</span>}
                      <small>{patientCode(p.patientNo)}</small>
                    </td>
                    <td className="pt-last">
                      {p.lastSeenAt ? <Day day={clinicToday(Date.parse(p.lastSeenAt))} today={today} /> : <span className="pt-muted">Not seen yet</span>}
                      {dx && <small title={dx}>{dx}</small>}
                    </td>
                    <td className="pt-next">
                      {p.nextFollowUp && (
                        <span className={`pt-due${p.nextFollowUp === today ? " is-today" : ""}`}>
                          <Day day={p.nextFollowUp} today={today} />
                        </span>
                      )}
                    </td>
                    <td className="pt-place">
                      {p.chamberId && chamberName(p.chamberId)}
                      {refs && <small title={refs}>Ref: {refs}</small>}
                    </td>
                    <td className="pt-created">{p.createdAt && <Day day={clinicToday(Date.parse(p.createdAt))} today={today} />}</td>
                    <td className="pt-del">
                      <button type="button" disabled={deleting === p.id} aria-label={`Delete ${p.name}`} title="Delete patient" onClick={() => void remove(p)}>
                        <TrashIcon />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <p className="pt-card pt-empty">{finder ? "No patient matches these rules. Remove one, or match any of them." : query ? `No patient found for “${query}”${created ? " created on these dates" : ""}.` : created ? "No patient was created on these dates." : "No patients yet. Patients you register or prescribe for appear here."}</p>
      )}
      {loading && rows.length === 0 && <p className="pt-muted">Loading…</p>}
      {more && (
        <button type="button" className="btn btn-secondary pt-more" disabled={loading} onClick={() => (error && page > 1 ? setAttempt((n) => n + 1) : setPage(page + 1))}>
          {loading ? "Loading…" : "Show more"}
        </button>
      )}
    </div>
  );
}

/** A day in the list: near ones by name, with the date on hover. */
function Day({ day, today }: { day: string; today: string }) {
  const date = dayText(day, { day: "numeric", month: "short", year: "numeric" });
  const near = day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : day === addDays(today, -1) ? "Yesterday" : "";
  return near ? <span title={date}>{near}</span> : <>{date}</>;
}

const TrashIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.6 8.5h6.8l.6-8.5M6.7 7v3.8M9.3 7v3.8" />
  </svg>
);
