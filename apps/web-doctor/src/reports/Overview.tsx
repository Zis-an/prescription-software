import { useEffect, useState } from "react";
import { request } from "../api/client";
import type { Named } from "./advanced";
import { Bars } from "./Bars";
import { COMPARED, NOW, periodLabel, type Unit } from "./labels";
import { compared, Tile, Top } from "./parts";

type Counts = { prescriptions: number; patients: number; newPatients: number; appointments: number };
type Row = Counts & { from: string; to: string };
type Report = { unit: Unit; periods: Row[]; now: Row; before: Row; topDiagnoses: Named[]; topMedicines: Named[] };

const METRICS: { key: keyof Counts; label: string }[] = [
  { key: "prescriptions", label: "Prescriptions" },
  { key: "patients", label: "Patients prescribed for" },
  { key: "newPatients", label: "New patients registered" },
  { key: "appointments", label: "Appointments" },
];
const UNITS: [Unit, string][] = [
  ["day", "Day"],
  ["week", "Week"],
  ["month", "Month"],
];

/** The basic report, in every plan: four counts, one of them as a chart, and what was written most. */
export function Overview({ chamberId }: { chamberId: string }) {
  const [unit, setUnit] = useState<Unit>("week");
  const [metric, setMetric] = useState<keyof Counts>("prescriptions");
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setError("");
    request<Report>(`/reports/basic?unit=${unit}${chamberId ? `&chamberId=${encodeURIComponent(chamberId)}` : ""}`)
      .then((r) => live && setData(r))
      .catch((e) => {
        if (!live) return;
        // Never another chamber's or period's figures under this choice.
        setData(null);
        setError(e instanceof Error ? e.message : "Could not load the report");
      });
    return () => {
      live = false;
    };
  }, [unit, chamberId, attempt]);

  const shown = METRICS.find((m) => m.key === metric)!;
  return (
    <>
      <div className="rp-bar">
        <span className="rp-units" role="group" aria-label="Count by">
          {UNITS.map(([u, label]) => (
            <button key={u} type="button" aria-pressed={unit === u} className={unit === u ? "is-on" : ""} onClick={() => setUnit(u)}>
              {label}
            </button>
          ))}
        </span>
        {data && <span className="rp-muted">{NOW[data.unit]}, so far</span>}
      </div>

      {error && (
        <p className="rp-error" role="alert">
          {error}{" "}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {!data && !error && <p className="rp-muted">Loading…</p>}

      {data && (
        <>
          <div className="rp-tiles" role="group" aria-label="Choose what the chart shows">
            {METRICS.map((m) => (
              <Tile key={m.key} label={m.label} value={data.now[m.key]} note={compared(data.now[m.key], data.before[m.key], COMPARED[data.unit])} on={metric === m.key} onClick={() => setMetric(m.key)} />
            ))}
          </div>
          <Bars title={`${shown.label}, last ${data.periods.length} ${data.unit}s`} bars={data.periods.map((p) => ({ key: p.from, label: periodLabel(data.unit, p.from, p.to), n: p[metric] }))} />
          <div className="rp-grid">
            <Top title="Most common diagnoses" rows={data.topDiagnoses} />
            <Top title="Most prescribed medicines" rows={data.topMedicines} />
          </div>
          <details className="rp-card rp-numbers">
            <summary>Show the numbers</summary>
            <div className="rp-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{UNITS.find(([u]) => u === data.unit)![1]}</th>
                    {METRICS.map((m) => (
                      <th key={m.key}>{m.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...data.periods].reverse().map((p) => (
                    <tr key={p.from}>
                      <th scope="row">{periodLabel(data.unit, p.from, p.to)}</th>
                      {METRICS.map((m) => (
                        <td key={m.key}>{p[m.key]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </>
  );
}
