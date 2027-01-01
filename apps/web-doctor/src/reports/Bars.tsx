import { useState } from "react";
import { niceMax } from "./labels";

/** A column for each period; pointing at one, or moving to it with Tab, reads it out. */
export function Bars({ title, bars, show = String }: { title: string; bars: { key: string; label: string; n: number }[]; show?: (n: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  // Refunds can be more than a day's income: such a column stays empty, and the readout says it.
  const max = niceMax(bars.map((b) => b.n));
  const last = bars.length - 1;
  const read = at !== null ? bars[at] : undefined;
  return (
    <section className="rp-card">
      <div className="rp-bars-head">
        <h2>{title}</h2>
        {read && (
          <span role="status">
            {read.label} <b>{show(read.n)}</b>
          </span>
        )}
      </div>
      <div className="rp-plot">
        <span className="rp-max">{show(max)}</span>
        <div className="rp-bars" onMouseLeave={() => setAt(null)}>
          {bars.map((b, i) => (
            <button
              key={b.key}
              type="button"
              className={`${i === last ? "is-now" : ""}${at === i ? " is-at" : ""}`}
              aria-label={`${b.label}: ${show(b.n)}`}
              onMouseEnter={() => setAt(i)}
              onFocus={() => setAt(i)}
              onBlur={() => setAt(null)}
              onClick={() => setAt(i)}
            >
              <i style={{ height: `${(Math.max(0, b.n) / max) * 100}%` }} />
            </button>
          ))}
        </div>
        <div className="rp-axis" aria-hidden="true">
          <span>{bars[0]?.label}</span>
          {last > 0 && <span>{bars[last].label}</span>}
        </div>
      </div>
    </section>
  );
}
