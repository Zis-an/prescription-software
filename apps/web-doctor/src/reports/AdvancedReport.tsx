import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../api/client";
import { clinicToday, dayText } from "../appointments/days";
import { emptyContent } from "../editor/content";
import { printData } from "../editor/visit/output";
import { useAuth } from "../lib/auth";
import { useLocale } from "../lib/i18n";
import { useChamberOf, usePrintSheet, useProfileChoice } from "../patients/pastSheet";
import { DAYS, hourText, kept, perRx, rangeDays, RANGES, stepLabel, tables, taka, toCsv, toHtml, WEEK, type Advanced, type Booked, type RangeKey } from "./advanced";
import { Bars } from "./Bars";
import { AgeAndSex, compared, Split, Tile, Top } from "./parts";

const day = (d: string) => dayText(d, { day: "numeric", month: "short", year: "numeric" });

/** In place of the report, in a plan without it. */
export function AdvancedLocked() {
  return (
    <section className="rp-card rp-locked">
      <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <h2>Advanced report is not in your plan</h2>
      <ul>
        <li>New and returning patients, age and sex</li>
        <li>Top complaints, diagnoses, medicines and tests</li>
        <li>Busiest days and hours, and missed follow-ups</li>
        <li>Income over time, and your chambers compared</li>
        <li>Any dates, print and Excel</li>
      </ul>
      <Link className="btn" to="/billing">
        See plans
      </Link>
    </section>
  );
}

/** The Advanced report over any dates of up to a year. */
export function AdvancedReport({ chamberId }: { chamberId: string }) {
  const { session } = useAuth();
  const { locale } = useLocale();
  const chamberOf = useChamberOf();
  const profile = useProfileChoice();
  const printSheet = usePrintSheet();
  const today = clinicToday();
  const [key, setKey] = useState<RangeKey | "own">("30d");
  const [own, setOwn] = useState(() => rangeDays("30d", today));
  const [data, setData] = useState<Advanced | null>(null);
  const [dataOf, setDataOf] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { from, to } = key === "own" ? own : rangeDays(key, today);

  useEffect(() => {
    if (!from || !to) return;
    let live = true;
    setError("");
    // Typing a date changes it several times.
    const wait = window.setTimeout(() => {
      request<Advanced>(`/reports/advanced?from=${from}&to=${to}${chamberId ? `&chamberId=${encodeURIComponent(chamberId)}` : ""}`).then(
        (r) => {
          if (!live) return;
          setData(r);
          setDataOf(chamberId);
        },
        (e) => {
          if (!live) return;
          // Never the old dates' figures under the new dates.
          setData(null);
          setError(e instanceof Error ? e.message : "Could not load the report");
        },
      );
    }, key === "own" ? 400 : 0);
    return () => {
      live = false;
      window.clearTimeout(wait);
    };
  }, [from, to, chamberId, key, attempt]);

  const place = chamberId ? (chamberOf(chamberId)?.name ?? "") : "All chambers";
  const title = data ? `${day(data.from)} to ${day(data.to)}, ${place}` : "";
  const excel = () => {
    const url = URL.createObjectURL(new Blob([toCsv(`Report ${title}`, tables(data!))], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `report-${data!.from}-to-${data!.to}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const print = async () => {
    const chamber = chamberOf(chamberId);
    const sheet = printData({ content: emptyContent(), patient: null, doctor: session?.doctor, chamber, queueRow: null, saved: { id: "practice-report", authoredOn: today }, today, locale });
    await printSheet(await profile.configFor(chamber), sheet, { certificate: { title: "Practice Report", html: toHtml(title, tables(data!)) } });
  };

  const fresh = data && data.from === from && data.to === to && dataOf === chamberId;
  return (
    <>
      <div className="rp-bar">
        <span className="rp-units" role="group" aria-label="Dates">
          {RANGES.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={key === k} className={key === k ? "is-on" : ""} onClick={() => setKey(k)}>
              {label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={key === "own"}
            className={key === "own" ? "is-on" : ""}
            onClick={() => {
              if (key !== "own") setOwn(rangeDays(key, today));
              setKey("own");
            }}
          >
            Dates…
          </button>
        </span>
        {key === "own" && (
          <span className="rp-dates">
            <input type="date" aria-label="From" value={own.from} max={own.to || today} onChange={(e) => setOwn({ ...own, from: e.target.value })} />
            to
            <input type="date" aria-label="To" value={own.to} min={own.from} max={today} onChange={(e) => setOwn({ ...own, to: e.target.value })} />
          </span>
        )}
        <span className="rp-do">
          <button type="button" className="btn btn-secondary btn-sm" disabled={!fresh} onClick={() => void print()}>
            Print
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!fresh} onClick={excel}>
            Excel
          </button>
        </span>
      </div>

      {error && (
        <p className="rp-error" role="alert">
          {error}{" "}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {!data && !error && <p className="rp-muted">{from && to ? "Loading…" : "Choose the first and the last day"}</p>}
      {data && <Figures a={data} oneChamber={!!chamberId} busy={!fresh} />}
    </>
  );
}

function Figures({ a, oneChamber, busy }: { a: Advanced; oneChamber: boolean; busy: boolean }) {
  const length = Math.round((Date.parse(a.to) - Date.parse(a.from)) / 86_400_000) + 1;
  const before = length === 1 ? "the day before" : `the ${length} days before`;
  const money = a.now.income !== null;
  const bars = (of: (s: Advanced["steps"][number]) => number) => a.steps.map((s) => ({ key: s.from, label: stepLabel(a.unit, s), n: of(s) }));
  return (
    <div className="rp-figures" aria-busy={busy}>
      <p className="rp-muted">
        {day(a.from)} to {day(a.to)}
      </p>
      <div className="rp-tiles">
        <Tile label="Patients prescribed for" value={a.now.patients} note={compared(a.now.patients, a.earlier.patients, before)} />
        <Tile label="Prescriptions" value={a.now.prescriptions} note={compared(a.now.prescriptions, a.earlier.prescriptions, before)} />
        {money && <Tile label="Income" value={taka(a.now.income!)} note={`${taka(a.earlier.income ?? 0)} in ${before}`} />}
        <Tile label="Medicines per prescription" value={perRx(a)} note="on average" />
      </div>

      <h2 className="rp-part">Patients</h2>
      <div className="rp-grid">
        <section className="rp-card">
          <h2>New and returning</h2>
          <Split
            parts={[
              { key: "first", label: "First visit", n: a.people.first },
              { key: "returning", label: "Came back", n: a.people.returning },
            ]}
          />
          <p className="rp-note">First visit: you had not prescribed for the patient before, in any chamber.</p>
        </section>
        <AgeAndSex people={a.people} />
      </div>

      <h2 className="rp-part">Clinical</h2>
      <div className="rp-grid">
        <Top title="Most common complaints" rows={a.topComplaints} />
        <Top title="Most common diagnoses" rows={a.topDiagnoses} />
        <Top title="Most prescribed medicines" rows={a.topMedicines} />
        <Top title="Tests advised most" rows={a.topTests} />
      </div>

      <h2 className="rp-part">{money ? "Visits and income" : "Visits"}</h2>
      <div className="rp-grid">
        <Bars title="Prescriptions over time" bars={bars((s) => s.prescriptions)} />
        {money && <Bars title="Income over time" bars={bars((s) => s.income ?? 0)} show={taka} />}
        <Busy hours={a.hours} />
        <section className="rp-card">
          <h2>Follow-ups and appointments</h2>
          <BookedBlock title="Follow-ups you asked for" b={a.followUps} />
          <BookedBlock title="Other appointments" b={a.appointments} />
        </section>
      </div>
      {!oneChamber && a.chambers.length > 1 && (
        <section className="rp-card rp-numbers">
          <h2>Chambers compared</h2>
          <div className="rp-scroll">
            <table>
              <thead>
                <tr>
                  <th>Chamber</th>
                  <th>Prescriptions</th>
                  <th>Patients</th>
                  {money && <th>Income</th>}
                </tr>
              </thead>
              <tbody>
                {a.chambers.map((c) => (
                  <tr key={c.name}>
                    <th scope="row">{c.name}</th>
                    <td>{c.prescriptions}</td>
                    <td>{c.patients}</td>
                    {money && <td>{taka(c.income ?? 0)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {money && <p className="rp-note">Income is visit fees and dental payments less refunds, as in Accounts.</p>}
    </div>
  );
}

function BookedBlock({ title, b }: { title: string; b: Booked }) {
  const rate = kept(b);
  return (
    <div className="rp-booked">
      <h3>
        {title} {rate !== null && <small>{rate}% came</small>}
      </h3>
      {b.seen + b.missed + b.cancelled + b.open === 0 ? (
        <p className="rp-muted">None on these days.</p>
      ) : (
        <p>
          <span>
            <b>{b.seen}</b> came
          </span>
          <span className={b.missed ? "is-missed" : ""}>
            <b>{b.missed}</b> missed
          </span>
          <span>
            <b>{b.cancelled}</b> cancelled
          </span>
          {b.open > 0 && (
            <span>
              <b>{b.open}</b> still to come
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/** Prescriptions by weekday and hour: the darker, the busier. */
function Busy({ hours }: { hours: Advanced["hours"] }) {
  const [at, setAt] = useState("");
  const used = hours.map((h) => h.hour);
  const first = Math.min(...used);
  const cols = hours.length ? Array.from({ length: Math.max(...used) - first + 1 }, (_, i) => first + i) : [];
  const max = Math.max(1, ...hours.map((h) => h.n));
  return (
    <section className="rp-card">
      <div className="rp-bars-head">
        <h2>Busiest days and hours</h2>
        {at && <span role="status">{at}</span>}
      </div>
      {!hours.length ? (
        <p className="rp-muted">Nothing yet.</p>
      ) : (
        <>
          <div className="rp-scroll">
            <table className="rp-heat" onMouseLeave={() => setAt("")}>
              <thead>
                <tr>
                  <td />
                  {cols.map((h) => (
                    <th key={h} scope="col">
                      {hourText(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {WEEK.map((d) => (
                  <tr key={d}>
                    <th scope="row">{DAYS[d]}</th>
                    {cols.map((h) => {
                      const n = hours.find((x) => x.day === d && x.hour === h)?.n ?? 0;
                      const share = n / max;
                      return (
                        <td key={h} className={share > 0.55 ? "is-dark" : ""} style={n ? { backgroundColor: `color-mix(in srgb, #0b5f4b ${Math.round(15 + share * 85)}%, #ffffff)` } : undefined} onMouseEnter={() => setAt(`${DAYS[d]}, ${hourText(h)}: ${n}`)}>
                          {n || ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="rp-note">Prescriptions by the hour they were saved.</p>
        </>
      )}
    </section>
  );
}
