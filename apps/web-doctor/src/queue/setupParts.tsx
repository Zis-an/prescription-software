import type { ReactNode } from "react";

/** Rows of the setup page: a label with its control. */
export const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="qs-row">
    <span>
      {label}
      {hint && <small>{hint}</small>}
    </span>
    {children}
  </div>
);

export const Switch = ({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) => (
  <label className="qs-row">
    <span>
      {label}
      {hint && <small>{hint}</small>}
    </span>
    <input type="checkbox" role="switch" className="hdr-switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

export const Grip = () => (
  <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true" fill="currentColor">
    {[3, 8, 13].flatMap((y) => [2.5, 7.5].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.3" />))}
  </svg>
);
