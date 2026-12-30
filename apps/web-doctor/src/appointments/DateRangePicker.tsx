import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { addDays, dayText, monthGrid, monthOf, pickDay } from "./days";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

const short = (day: string) => dayText(day, { day: "numeric", month: "short", year: "numeric" });

/**
 * One button that shows the chosen day or range and opens a calendar. A click
 * chooses that day at once; a click on a second day makes it a range and
 * closes the calendar. The usual ranges are in a row above the days.
 */
export function DateRangePicker({ from, to, today, onChange }: { from: string; to: string; today: string; onChange: (from: string, to: string) => void }) {
  const [open, setOpen] = useState(false);
  /** First day of the month on show. */
  const [month, setMonth] = useState(monthOf(from)[0]);
  /** The day clicked first: the next click may make a range with it. */
  const [start, setStart] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  /** The day the arrow keys are on. */
  const [cursor, setCursor] = useState(from);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const moving = useRef(false);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);

  // An arrow key may have turned the page: the day is focused once it is there.
  useEffect(() => {
    if (!moving.current) return;
    moving.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor]);

  const show = () => {
    setMonth(monthOf(from)[0]);
    setCursor(from);
    setStart(null);
    setHover(null);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const turn = (n: number) => {
    const first = monthOf(addDays(month, n < 0 ? -1 : 31))[0];
    setMonth(first);
    setCursor(first);
  };
  const pick = (day: string) => {
    const next = pickDay(start, day);
    onChange(next.from, next.to);
    setStart(next.start);
    setCursor(day);
    if (!next.start) close();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = STEP[e.key];
    if (!step) return;
    e.preventDefault();
    const day = addDays(cursor, step);
    moving.current = true;
    setCursor(day);
    setHover(day);
    setMonth(monthOf(day)[0]);
  };

  const presets: [string, string, string][] = [
    ["Today", today, today],
    ["Tomorrow", addDays(today, 1), addDays(today, 1)],
    ["Next 7 days", today, addDays(today, 6)],
    ["This month", ...monthOf(today)],
  ];
  // While the second day is being chosen, the range follows the pointer.
  const seen = start && hover ? pickDay(start, hover) : { from, to };
  const name = presets.slice(0, 2).find(([, f, t]) => f === from && t === to)?.[0];
  const text = from === to ? `${name ? `${name}, ` : ""}${short(from)}` : `${short(from)} – ${short(to)}`;

  return (
    <div
      ref={box}
      className="dr"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        close();
      }}
    >
      <button ref={button} type="button" className="q-input dr-button" aria-haspopup="dialog" aria-expanded={open} aria-label={`Dates: ${text}`} onClick={() => (open ? setOpen(false) : show())}>
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <rect x="2" y="3" width="12" height="11" rx="1.5" />
          <path d="M2 6.5h12M5 1.5v3M11 1.5v3" />
        </svg>
        {text}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="dr-pop" role="dialog" aria-label="Choose a date or a range">
          <div className="ap-quick">
            {presets.map(([label, f, t]) => (
              <button
                key={label}
                type="button"
                className={`ap-chip${from === f && to === t ? " is-on" : ""}`}
                aria-pressed={from === f && to === t}
                onClick={() => {
                  onChange(f, t);
                  close();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="dr-month">
            <button type="button" className="q-icon" aria-label="Previous month" onClick={() => turn(-1)}>
              ‹
            </button>
            <strong aria-live="polite">{dayText(month, { month: "long", year: "numeric" })}</strong>
            <button type="button" className="q-icon" aria-label="Next month" onClick={() => turn(1)}>
              ›
            </button>
          </div>
          <div ref={grid} className="dr-grid" onKeyDown={onKeyDown} onMouseLeave={() => setHover(null)}>
            {WEEKDAYS.map((d) => (
              <span key={d} className="dr-weekday" aria-hidden="true">
                {d}
              </span>
            ))}
            {monthGrid(month).map((day) => {
              const edge = day === seen.from || day === seen.to;
              const inside = day >= seen.from && day <= seen.to;
              const cls = [
                "dr-day",
                day.slice(0, 7) !== month.slice(0, 7) && "is-out",
                day === today && "is-today",
                inside && "is-in",
                edge && "is-edge",
                day === seen.from && "is-first",
                day === seen.to && "is-last",
              ];
              return (
                <button
                  key={day}
                  type="button"
                  data-day={day}
                  className={cls.filter(Boolean).join(" ")}
                  tabIndex={day === cursor ? 0 : -1}
                  aria-label={dayText(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  aria-pressed={inside}
                  aria-current={day === today ? "date" : undefined}
                  onMouseEnter={() => setHover(day)}
                  onClick={() => pick(day)}
                >
                  <span>{Number(day.slice(8))}</span>
                </button>
              );
            })}
          </div>
          <div className="dr-foot">
            <span className="q-muted">{start ? "Click another day for a range" : "Click a day, or two days for a range"}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={close}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
