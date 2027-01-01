import { useCallback, useEffect, useMemo, useState } from "react";
import { ageText } from "../../../../shared/age.mjs";
import type { PatientChart } from "../../api/client";
import { clinicToday, dayText } from "../../appointments/days";
import { emptyContent, type RxLine } from "../../editor/content";
import { medName } from "../../editor/sections/medicine/format";
import { printData } from "../../editor/visit/output";
import { contentAsWritten } from "../../editor/visit/pastVisit";
import { useAuth } from "../../lib/auth";
import { useDialog } from "../../lib/dialog";
import { useLocale } from "../../lib/i18n";
import { useToast } from "../../lib/toast";
import { useChamberOf, usePrintSheet, useProfileChoice } from "../pastSheet";
import { dayOf, labRows } from "../timeline";
import { addMedicine, changeLine, changeMedicine, deleteLine, deleteMedicine, listLongTerm, recordLine, type Line, type Medicine } from "./api";
import { LineDialog, type LineKind } from "./LineDialog";
import { doseNow, everyText, inOrder, isStopped, lineText, logHtml, startedOn, testsDue, type Result, type TestDue } from "./log";
import { MedicineDialog, type Known } from "./MedicineDialog";
import "./longterm.css";

const why = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const day = (d: string) => dayText(d, { day: "numeric", month: "short", year: "numeric" });

export const resultsOf = (chart: PatientChart): Result[] => labRows(chart).map((l) => ({ name: l.name, value: l.value, unit: l.unit, day: dayOf(l.at) }));

/** Medicines written for the patient, newest first, to choose from instead of typing. */
function knownMedicines(chart: PatientChart, pad: readonly RxLine[]): Known[] {
  const lines = [...pad, ...chart.prescriptions.flatMap((rx) => contentAsWritten(rx).rx)];
  const seen = new Map<string, Known>();
  for (const l of lines) {
    // The strength goes with the dose: it changes when the dose does, the medicine does not.
    const name = l.brand.trim() && medName({ ...l, strength: "" }).trim();
    const dose = [l.strength, l.dose && `${l.dose} ${l.unit}`].map((t) => t.trim()).filter(Boolean).join(", ");
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), { name, dose });
  }
  return [...seen.values()].slice(0, 12);
}

type Asked = { add: true } | { edit: Medicine } | { line: LineKind; of: Medicine; change?: Line };

/** Disease-control log: each long-term medicine with its tests due and what every visit found. */
export function LongTermTab({ chart, doctorId, pad, onCount, onForm }: {
  chart: PatientChart;
  doctorId: string;
  /** Medicines on the open prescription. */
  pad?: readonly RxLine[];
  onCount?: (n: number) => void;
  /** True while a form is open over the log. */
  onForm?: (open: boolean) => void;
}) {
  const { session } = useAuth();
  const { locale } = useLocale();
  const { confirm } = useDialog();
  const { toast } = useToast();
  const chamberOf = useChamberOf();
  const profile = useProfileChoice();
  const printSheet = usePrintSheet();
  const p = chart.patient;
  const today = clinicToday();
  const [list, setList] = useState<Medicine[] | null>(null);
  const [error, setError] = useState("");
  const [asked, setAsked] = useState<Asked | null>(null);
  const results = useMemo(() => resultsOf(chart), [chart]);
  const known = useMemo(() => knownMedicines(chart, pad ?? []), [chart, pad]);

  const show = useCallback(
    (rows: Medicine[]) => {
      setList(rows);
      onCount?.(rows.filter((m) => !isStopped(m)).length);
    },
    [onCount],
  );
  const load = useCallback(() => {
    setError("");
    listLongTerm(p.id).then(show, (e) => setError(why(e, "Could not load the long-term medicines")));
  }, [p.id, show]);
  useEffect(load, [load]);
  useEffect(() => onForm?.(asked !== null), [asked, onForm]);

  if (error)
    return (
      <p className="pt-pane pt-error" role="alert">
        {error}{" "}
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
          Try again
        </button>
      </p>
    );
  if (!list) return <p className="pt-pane pt-muted">Loading…</p>;

  const saved = (rows: Medicine[], text: string) => {
    show(rows);
    setAsked(null);
    toast(text, "ok");
  };
  const removeMedicine = async (m: Medicine) => {
    if (!(await confirm(`Remove ${m.name} and its whole log? Only for a medicine added by mistake. To end a treatment, use Stop.`, { title: "Remove medicine", confirmText: "Remove", danger: true, focusCancel: true }))) return;
    try {
      saved(await deleteMedicine(m.id), `${m.name} removed`);
    } catch (e) {
      toast(why(e, "Could not remove this medicine"), "err");
    }
  };
  const removeLine = async (m: Medicine, e: Line) => {
    if (!(await confirm(`Remove the line of ${day(e.day)} from ${m.name}?`, { title: "Remove line", confirmText: "Remove", danger: true, focusCancel: true }))) return;
    try {
      show(await deleteLine(e.id));
    } catch (ex) {
      toast(why(ex, "Could not remove this line"), "err");
    }
  };
  const print = async () => {
    const chamber = chamberOf(p.chamberId);
    const who: Array<[string, string]> = [["Name", p.name], ["Age", ageText(p, today)], ["Sex", p.sex], ["Mobile", p.phone]];
    const sheet = printData({ content: emptyContent(), patient: p, doctor: session?.doctor, chamber, queueRow: null, saved: { id: "disease-control-log", authoredOn: today }, today, locale });
    await printSheet(await profile.configFor(chamber), sheet, { certificate: { title: "Disease-control Log", html: logHtml(who, list, results, today) } });
  };

  const card = (m: Medicine) => {
    const own = m.doctor.id === doctorId;
    const stopped = isStopped(m);
    const due = testsDue(m, results, today);
    return (
      <section key={m.id} className="lt-card" aria-label={m.name}>
        <header>
          <div>
            <h2>{m.name}</h2>
            <p>
              {doseNow(m) && <strong>{doseNow(m)}</strong>}
              {[m.reason && `for ${m.reason}`, stopped ? `stopped ${day(m.entries[m.entries.length - 1].day)}` : `since ${day(startedOn(m))}`, !own && m.doctor.fullName].filter(Boolean).map((t) => (
                <span key={String(t)}>{t}</span>
              ))}
            </p>
          </div>
          {own && (
            <div className="lt-act">
              {stopped ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAsked({ line: "again", of: m })}>
                  Start again
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => setAsked({ line: "review", of: m })}>
                    + Record today
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAsked({ line: "stop", of: m })}>
                    Stop
                  </button>
                </>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAsked({ edit: m })}>
                Edit
              </button>
            </div>
          )}
        </header>

        {due.length > 0 && (
          <ul className="lt-tests" aria-label="Tests to repeat">
            {due.map((t) => (
              <li key={t.name} className={`is-${t.state}`}>
                <strong>{t.name}</strong> <span>{dueText(t, today)}</span>
                <small>
                  {everyText(t)} · {t.last ? `last ${t.last.result ? `${t.last.result}, ` : ""}${day(t.last.day)}` : "not done yet"}
                </small>
              </li>
            ))}
          </ul>
        )}

        <ol className="lt-log" aria-label="Log, newest first">
          {m.entries
            .map((e, i) => (
              <li key={e.id}>
                <span className="lt-day">{day(e.day)}</span>
                <span className="lt-what">
                  <strong>{lineText(m, i)}</strong>
                  {[e.effect, e.sideEffects && (/^none$/i.test(e.sideEffects) ? "No side effects" : `Side effects: ${e.sideEffects}`), e.testsDone.length > 0 && `Tests: ${e.testsDone.join(", ")}`, e.note].filter(Boolean).map((t, k) => (
                    <span key={k}>{t}</span>
                  ))}
                </span>
                {own && (
                  <span className="lt-line-act">
                    <button type="button" className="pt-link" aria-label={`Change the line of ${day(e.day)}`} onClick={() => setAsked({ line: i === 0 ? "start" : e.stopped ? "stop" : "review", of: m, change: e })}>
                      Change
                    </button>
                    {i > 0 && (
                      <button type="button" className="pt-link" aria-label={`Remove the line of ${day(e.day)}`} onClick={() => void removeLine(m, e)}>
                        Remove
                      </button>
                    )}
                  </span>
                )}
              </li>
            ))
            .reverse()}
        </ol>
      </section>
    );
  };

  const ordered = inOrder(list);
  const active = ordered.filter((m) => !isStopped(m));
  const stopped = ordered.filter(isStopped);
  return (
    <div className="pt-pane lt">
      <div className="lt-bar">
        <button type="button" className="btn" onClick={() => setAsked({ add: true })}>
          + Add medicine
        </button>
        <button type="button" className="btn btn-secondary" disabled={!list.length} onClick={() => void print()}>
          Print log
        </button>
      </div>
      {!list.length && <p className="pt-empty">No long-term medicine yet. Add one to follow its dose, effect, side effects and the tests to repeat.</p>}
      {active.map(card)}
      {stopped.length > 0 && (
        <details className="lt-stopped" open={!active.length}>
          <summary>Stopped medicines ({stopped.length})</summary>
          {stopped.map(card)}
        </details>
      )}

      {asked && "line" in asked && (
        <LineDialog
          kind={asked.line}
          medicine={asked.of}
          change={asked.change}
          onClose={() => setAsked(null)}
          onSave={async (line) => saved(asked.change ? await changeLine(asked.change.id, line) : await recordLine(asked.of.id, line), `${asked.of.name}: saved`)}
        />
      )}
      {asked && !("line" in asked) && (
        <MedicineDialog
          medicine={"edit" in asked ? asked.edit : null}
          known={known}
          testNames={results.map((r) => r.name)}
          onClose={() => setAsked(null)}
          onAdd={async (m) => saved(await addMedicine(p.id, m), `${m.name} added`)}
          onChange={async (id, m) => saved(await changeMedicine(id, m), `${m.name}: saved`)}
          onRemove={(m) => void removeMedicine(m)}
        />
      )}
    </div>
  );
}

function dueText(t: TestDue, today: string): string {
  if (t.state !== "late") return t.due === today ? "due today" : `due ${day(t.due)}`;
  const days = Math.round((Date.parse(today) - Date.parse(t.due)) / 86_400_000);
  return `late by ${days} ${days === 1 ? "day" : "days"}`;
}
