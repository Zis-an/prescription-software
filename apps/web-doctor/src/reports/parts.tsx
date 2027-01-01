import { change } from "./labels";
import type { Named, People, Sex } from "./advanced";

/** One headline number. With `onClick` it also chooses what the chart below shows. */
export function Tile({ label, value, note, on, onClick }: { label: string; value: string | number; note?: string; on?: boolean; onClick?: () => void }) {
  const inside = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note || "\u00a0"}</small>
    </>
  );
  return onClick ? (
    <button type="button" className={`rp-tile${on ? " is-on" : ""}`} aria-pressed={on} onClick={onClick}>
      {inside}
    </button>
  ) : (
    <div className="rp-tile">{inside}</div>
  );
}

export const compared = (now: number, before: number, what: string) => `${change(now, before)} ${what}`;

export function Top({ title, rows, hint }: { title: string; rows: Named[]; hint?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section className="rp-card">
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p className="rp-muted">{hint ?? "Nothing yet."}</p>
      ) : (
        <ol className="rp-top">
          {rows.map((r) => (
            <li key={r.name}>
              <span title={r.name}>{r.name}</span>
              <span className="rp-hbar">
                <i style={{ width: `${(r.count / max) * 100}%` }} />
              </span>
              <b>{r.count}</b>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Parts of a whole as one bar, each named with its number below. */
export function Split({ parts }: { parts: { key: string; label: string; n: number }[] }) {
  const all = parts.reduce((sum, p) => sum + p.n, 0);
  return (
    <>
      {all > 0 && (
        <div className="rp-split" aria-hidden="true">
          {parts.map((p) => p.n > 0 && <i key={p.key} className={`is-${p.key}`} style={{ flexGrow: p.n }} />)}
        </div>
      )}
      <ul className="rp-parts">
        {parts.map((p) => (
          <li key={p.key}>
            <i className={`is-${p.key}`} aria-hidden="true" />
            <span>{p.label}</span>
            <b>{p.n}</b>
            <small>{all ? `${Math.round((p.n / all) * 100)}%` : ""}</small>
          </li>
        ))}
      </ul>
    </>
  );
}

const SEXES: [Sex, string][] = [
  ["female", "Female"],
  ["male", "Male"],
  ["other", "Other or not recorded"],
];

/** Patients by age and sex. "Other" and "No age" are there only when someone is in them. */
export function AgeAndSex({ people }: { people: People }) {
  const count = (a: Record<Sex, number>) => a.female + a.male + a.other;
  const sexes = SEXES.filter(([k]) => k !== "other" || people.ages.some((a) => a.other));
  const ages = people.ages.filter((a, i) => i < people.ages.length - 1 || count(a));
  const max = Math.max(1, ...ages.flatMap((a) => sexes.map(([k]) => a[k])));
  return (
    <section className="rp-card">
      <h2>Age and sex</h2>
      {!ages.some(count) ? (
        <p className="rp-muted">Nothing yet.</p>
      ) : (
        <table className="rp-ages">
          <thead>
            <tr>
              <th scope="col">Age</th>
              {sexes.map(([k, label]) => (
                <th key={k} scope="col">
                  <i className={`is-${k}`} aria-hidden="true" />
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ages.map((a) => (
              <tr key={a.label}>
                <th scope="row">{a.label}</th>
                {sexes.map(([k]) => (
                  <td key={k}>
                    <span>
                      <i className={`is-${k}`} style={{ width: `${(a[k] / max) * 100}%` }} aria-hidden="true" />
                      <b>{a[k]}</b>
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
