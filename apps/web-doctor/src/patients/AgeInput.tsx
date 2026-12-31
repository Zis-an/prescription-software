import { useState } from "react";
import { ageInput, ageText, parseAge, todayBd, type Birth } from "../../../shared/age.mjs";
import "./age-input.css";

export { ageInput };

const slashed = (iso: string) => iso.split("-").reverse().join("/");
/** What a wrong age is answered with, in every form. */
export const AGE_HELP = "Write the age like 35, 5m, 2y 3m or 12d, or a date of birth like 12/03/2024.";

/** The typed age as patient fields: {} when empty, null when it cannot be read. */
export const ageFields = (text: string): Partial<Birth> | null => (text.trim() ? parseAge(text) : {});

/**
 * One box for age or date of birth: "35", "5m", "2y 3m", "12d", "12/03/2024".
 * It says at once how it was read; the calendar button picks a birth date.
 */
export function AgeInput({ value, onChange, className, ...rest }: { value: string; onChange: (v: string) => void; className?: string; required?: boolean; autoFocus?: boolean }) {
  const [picking, setPicking] = useState(false);
  const got = value.trim() ? parseAge(value) : null;
  const iso = got?.birthPrecision === "exact" ? got.birthDate : "";
  return (
    <span className="age-in">
      <span className="age-in-row">
        {picking ? (
          <input className={className} type="date" autoFocus max={todayBd()} value={iso} aria-label="Date of birth" onChange={(e) => onChange(e.target.value ? slashed(e.target.value) : "")} />
        ) : (
          <input className={className} autoComplete="off" value={value} placeholder="35, 5m or 2y 3m" onChange={(e) => onChange(e.target.value)} {...rest} />
        )}
        <button
          type="button"
          className="age-in-swap"
          aria-pressed={picking}
          title={picking ? "Type the age" : "Pick the date of birth"}
          onClick={(e) => {
            // Inside a <label>: the click must not also focus the box being replaced.
            e.preventDefault();
            setPicking(!picking);
          }}
        >
          {picking ? "Age" : "DOB"}
        </button>
      </span>
      {value.trim() && (
        <small className={`age-in-hint${got ? "" : " is-wrong"}`} aria-live="polite">
          {got ? `${ageText(got, undefined, "long")}${got.birthPrecision === "exact" ? `, born ${slashed(got.birthDate)}` : ""}` : "Try 35, 5m, 2y 3m, 12d or 12/03/2024"}
        </small>
      )}
    </span>
  );
}
