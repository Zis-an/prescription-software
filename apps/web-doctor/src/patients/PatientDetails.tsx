import type { ReactNode } from "react";
import type { PatientChart } from "../api/client";
import { shortDate } from "../editor/visit/pastVisit";
import { daysUntilFollowUp, followUpLabel } from "../lib/followUps";
import { dayOf, lastVitals, nextFollowUp } from "./timeline";

/** Next follow-up, details, conditions, regular medicines and last vitals. */
export function PatientDetails({ chart }: { chart: PatientChart }) {
  const p = chart.patient;
  const vitals = lastVitals(chart);
  const next = nextFollowUp(chart.followUps, dayOf(new Date().toISOString()));
  const facts: Array<[string, string]> = [
    ["Date of birth", p.birthDate && p.birthPrecision === "exact" ? shortDate(`${p.birthDate}T00:00:00`) : ""],
    ["Blood group", p.bloodGroup],
    ["Height", p.heightCm ? `${p.heightCm} cm` : ""],
    ["Weight", p.weightKg ? `${p.weightKg} kg` : ""],
    ["Address", p.address],
    // Only what was written: most patients have none of these.
    ...([
      [p.kinRelation || "Contact person", [p.kinName, p.kinPhone].filter(Boolean).join(", ")],
      ["Occupation", p.occupation],
      ["Email", p.email],
      ["National ID", p.nationalId],
    ] as Array<[string, string | undefined]>).flatMap(([label, value]): Array<[string, string]> => (value ? [[label, value]] : [])),
    ["Registered", chart.registeredAt ? shortDate(chart.registeredAt) : ""],
  ];
  return (
    <aside className="pt-card pt-details" aria-label="Patient details">
      <Block title="Next follow-up">
        {next ? (
          <p>
            <strong>{shortDate(`${next.date}T00:00:00`)}</strong> · {followUpLabel(daysUntilFollowUp(next.date) ?? 0)}
            {next.chamber && <small>{next.chamber.name}</small>}
          </p>
        ) : (
          <p className="pt-muted">None booked</p>
        )}
      </Block>
      <Block title="Details">
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </Block>
      <Block title="Conditions">
        <Items list={p.conditions} />
      </Block>
      <Block title="Regular medicines">
        <Items list={p.chronicMeds} />
      </Block>
      <Block title={vitals ? `Last vitals · ${shortDate(vitals.at)}` : "Last vitals"}>
        {vitals ? (
          <dl>
            {vitals.rows.map((v) => (
              <div key={v.key}>
                <dt>{v.label}</dt>
                <dd>{v.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="pt-muted">None recorded</p>
        )}
      </Block>
    </aside>
  );
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
);

const Items = ({ list }: { list: string[] }) =>
  list.length ? (
    <ul>
      {list.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  ) : (
    <p className="pt-muted">None recorded</p>
  );
