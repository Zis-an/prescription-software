import { useEffect, useMemo, useState } from "react";
import type { PatientChart } from "../api/client";
import { legacyText } from "../editor/visit/output";
import { contentAsWritten, shortDate } from "../editor/visit/pastVisit";
import { useToast } from "../lib/toast";
import { getBaselines, markBaseline } from "./baselines";
import { baselineDay, changeFrom, sinceBaseline, summaryDays, testGrid, type Baselines, type TestRow } from "./summary";
import { dayOf, labRows } from "./timeline";

const day = (d: string) => shortDate(`${d}T00:00:00`);
const FLAG = { high: "H", low: "L", critical: "!", "": "" } as const;
const FLAG_WORD = { high: "High", low: "Low", critical: "Critical", "": "" } as const;

/** Complaints, diagnoses and investigations by date, and how test results moved. */
export function SummaryTab({ chart }: { chart: PatientChart }) {
  const days = useMemo(
    () =>
      summaryDays(
        chart.prescriptions.map((rx) => {
          const on = dayOf(rx.authoredOn);
          const t = legacyText(contentAsWritten(rx), on);
          return { day: on, complaints: t.chiefComplaint.split("\n"), diagnoses: t.diagnosis.split("\n"), investigations: t.investigations };
        }),
      ),
    [chart],
  );
  const grid = useMemo(() => testGrid(labRows(chart), dayOf), [chart]);
  const { toast } = useToast();
  const patientId = chart.patient.id;
  /** Null until loaded, and when it cannot be: the grid works without. */
  const [marks, setMarks] = useState<Baselines | null>(null);
  const [marking, setMarking] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    getBaselines(patientId).then((m) => live && setMarks(m), () => {});
    return () => {
      live = false;
    };
  }, [patientId]);

  const mark = async (tests: TestRow[], on: string | null) => {
    if (busy) return;
    setBusy(true);
    try {
      setMarks(await markBaseline(patientId, tests.map((t) => t.name), on));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save the baseline", "err");
    }
    setBusy(false);
  };
  const base = new Map(grid.tests.map((t) => [t, baselineDay(t, marks ?? {})]));
  const compared = [...base.values()].some(Boolean);

  return (
    <div className="pt-pane">
      {days.length === 0 ? (
        <p className="pt-empty">No prescriptions yet.</p>
      ) : (
        <div className="pt-scroll">
          <table className="pt-sum">
            <thead>
              <tr>
                <th>Date</th>
                <th>Chief complaints</th>
                <th>Diagnosis</th>
                <th>Investigations</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day}>
                  <th scope="row">{day(d.day)}</th>
                  <Cell label="Chief complaints" items={d.complaints} />
                  <Cell label="Diagnosis" items={d.diagnoses} strong />
                  <Cell label="Investigations" items={d.investigations} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="pt-grid-head">
        <h2 className="pt-sub">Investigation results</h2>
        {marks && grid.tests.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" aria-pressed={marking} title="Baseline investigation chart: compare later results with this one" onClick={() => setMarking(!marking)}>
            {marking ? "Done" : compared ? "Change baseline" : "Set baseline"}
          </button>
        )}
      </div>
      {marking && <p className="pt-muted pt-hint">Press a result to compare later ones with it, or take all results of one day. Press it again to take the mark off.</p>}
      {grid.tests.length === 0 ? (
        <p className="pt-empty">No test results recorded yet.</p>
      ) : (
        <div className="pt-scroll">
          <table className="pt-sum pt-grid">
            <thead>
              <tr>
                <th>Test</th>
                <th>Trend</th>
                {compared && <th>From baseline</th>}
                {grid.days.map((d) => (
                  <th key={d}>
                    {day(d)}
                    {marking && (
                      <button type="button" className="pt-link pt-day-mark" disabled={busy} aria-label={`Use all results of ${day(d)} as baseline`} onClick={() => void mark(grid.tests.filter((t) => t.cells[d]), d)}>
                        Use this day
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.tests.map((t) => {
                const from = base.get(t) ?? null;
                const since = from ? sinceBaseline(t, from) : null;
                return (
                  <tr key={t.name}>
                    <th scope="row">
                      {t.name}
                      {t.unit && <small>{t.unit}</small>}
                    </th>
                    <td>
                      <Trend t={t} />
                    </td>
                    {compared && <td className="pt-since">{since ? <strong title={`${day(from!)} to ${day(since.day)}`}>{since.text}</strong> : from && <span className="pt-muted">no later result</span>}</td>}
                    {grid.days.map((d) => {
                      const c = t.cells[d];
                      const shown = c && (
                        <>
                          {c.value}
                          {c.unit !== t.unit && c.unit && ` ${c.unit}`}
                          {c.flag && (
                            <abbr title={FLAG_WORD[c.flag]} aria-label={FLAG_WORD[c.flag]}>
                              {FLAG[c.flag]}
                            </abbr>
                          )}
                        </>
                      );
                      const moved = c && from && d > from && d !== since?.day ? changeFrom(t.cells[from], c) : null;
                      return (
                        <td key={d} className={`${c?.flag ? `is-flag is-${c.flag}` : ""}${d === from ? " is-base" : ""}`}>
                          {marking && c ? (
                            <button type="button" className="pt-mark" disabled={busy} aria-pressed={d === from} aria-label={`${t.name} ${c.value} on ${day(d)}: baseline`} onClick={() => void mark([t], d === from ? null : d)}>
                              {shown}
                            </button>
                          ) : (
                            shown
                          )}
                          {d === from && <small>Baseline</small>}
                          {moved && <small>{moved.text}</small>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const Cell = ({ label, items, strong }: { label: string; items: string[]; strong?: boolean }) => (
  <td data-label={label}>{items.length ? <ul className={strong ? "is-strong" : ""}>{items.map((x) => <li key={x}>{x}</li>)}</ul> : <span className="pt-muted">—</span>}</td>
);

const W = 76;
const H = 24;

/** A small line of the results over time; its numbers are the cells beside it. */
function Trend({ t }: { t: TestRow }) {
  const p = t.points;
  if (p.length < 2) return null;
  const values = p.map((x) => x.value);
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const t0 = Date.parse(p[0].day);
  const span = Date.parse(p[p.length - 1].day) - t0 || 1;
  const x = (d: string) => 4 + ((Date.parse(d) - t0) / span) * (W - 8);
  const y = (v: number) => (range ? H - 4 - ((v - min) / range) * (H - 8) : H / 2);
  const last = p[p.length - 1];
  const change = Number((last.value - p[p.length - 2].value).toFixed(2));
  const text = `${t.name}: ${p.map((q) => `${q.value} on ${day(q.day)}`).join(", ")}`;
  return (
    <span className="pt-trend" title={text}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={text}>
        <polyline points={p.map((q) => `${x(q.day).toFixed(1)},${y(q.value).toFixed(1)}`).join(" ")} />
        <circle cx={x(last.day)} cy={y(last.value)} r="3" />
      </svg>
      <small>{change === 0 ? "same" : `${change > 0 ? "↑" : "↓"} ${Math.abs(change)}`}</small>
    </span>
  );
}
