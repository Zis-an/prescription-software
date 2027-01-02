import { ageText } from "../../../../shared/age.mjs";
import { useCallback, useEffect, useState } from "react";
import type { PatientChart } from "../../api/client";
import { clinicToday, dayText } from "../../appointments/days";
import { emptyContent } from "../../editor/content";
import { printData } from "../../editor/visit/output";
import { guardianText } from "../../editor/visit/pastVisit";
import { useAuth } from "../../lib/auth";
import { useDialog } from "../../lib/dialog";
import { useLocale } from "../../lib/i18n";
import { useToast } from "../../lib/toast";
import { useChamberOf, usePrintSheet, useProfileChoice } from "../pastSheet";
import { changeVaccine, deleteVaccine, listVaccines, recordVaccines } from "./api";
import { DoseDialog, type Asked } from "./DoseDialog";
import { cardHtml, cautions, doseName, knownBirth, nearBirth, nextOutside, outside, schedule, type Given, type Row } from "./schedule";
import "./vaccines.css";

const why = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const day = (d: string) => dayText(d, { day: "numeric", month: "short", year: "numeric" });
const canGive = (r: Row) => r.state === "now" || r.state === "late";

/** Immunisation record: the schedule for this patient, what was given and what is due. */
export function VaccinesTab({ chart, doctorId, onCount, onEditPatient }: { chart: PatientChart; doctorId: string; onCount: (n: number) => void; onEditPatient: () => void }) {
  const { session } = useAuth();
  const { locale } = useLocale();
  const { confirm } = useDialog();
  const { toast } = useToast();
  const chamberOf = useChamberOf();
  const profile = useProfileChoice();
  const printSheet = usePrintSheet();
  const p = chart.patient;
  const today = clinicToday();
  const [given, setGiven] = useState<Given[] | null>(null);
  const [error, setError] = useState("");
  const [asked, setAsked] = useState<Asked | null>(null);

  const show = useCallback(
    (rows: Given[]) => {
      setGiven(rows);
      onCount(rows.length);
    },
    [onCount],
  );
  const load = useCallback(() => {
    setError("");
    listVaccines(p.id).then(show, (e) => setError(why(e, "Could not load the vaccines")));
  }, [p.id, show]);
  useEffect(load, [load]);

  if (error)
    return (
      <p className="pt-pane pt-error" role="alert">
        {error}{" "}
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
          Try again
        </button>
      </p>
    );
  if (!given) return <p className="pt-pane pt-muted">Loading…</p>;

  const rows = schedule(p, given, today);
  const visits = [...new Set(rows.map((r) => r.visit))].map((visit) => ({ visit, rows: rows.filter((r) => r.visit === visit) }));
  const others = outside(p, given);
  const nexts = nextOutside(p, given, today);
  const due = rows.filter(canGive);
  const near = nearBirth(p) ? "about " : "";
  const needsBirth = rows.some((r) => r.age) && !knownBirth(p);

  const remove = async (g: Given) => {
    if (!(await confirm(`Remove ${g.dose ? `${g.name}, dose ${g.dose}` : g.name}? Only for a dose recorded by mistake.`, { title: "Remove vaccine", confirmText: "Remove", danger: true, focusCancel: true }))) return;
    try {
      show(await deleteVaccine(g.id));
    } catch (e) {
      toast(why(e, "Could not remove this dose"), "err");
    }
  };
  const print = async () => {
    const chamber = chamberOf(p.chamberId);
    const who: Array<[string, string]> = [
      ["Name", p.name],
      ["Date of birth", p.birthDate && p.birthPrecision === "exact" ? p.birthDate.split("-").reverse().join("/") : ""],
      ["Age", ageText(p, today)],
      ["Sex", p.sex],
      ["Guardian", guardianText(p)],
      ["Mobile", p.phone],
    ];
    const sheet = printData({ content: emptyContent(), patient: p, doctor: session?.doctor, chamber, queueRow: null, saved: { id: "immunisation-card", authoredOn: today }, today, locale });
    await printSheet(await profile.configFor(chamber), sheet, { certificate: { title: "Immunisation Card", html: cardHtml(p, who, given, today) } });
  };

  const details = (g: Given) => [g.brand, g.batchNo && `Batch ${g.batchNo}`, g.place, g.note, g.doctor.id !== doctorId && g.doctor.fullName].filter(Boolean).join(" · ");
  const buttons = (g: Given) =>
    g.doctor.id === doctorId && (
      <>
        <button type="button" className="pt-link" aria-label={`Change ${g.name}`} onClick={() => setAsked({ change: g })}>
          Change
        </button>
        <button type="button" className="pt-link" aria-label={`Remove ${g.name}`} onClick={() => void remove(g)}>
          Remove
        </button>
      </>
    );

  return (
    <div className="pt-pane vc">
      <div className="vc-bar">
        <button type="button" className="btn" disabled={!due.length} onClick={() => setAsked({ doses: due })}>
          {due.length ? `Record the ${due.length} due` : "Nothing due today"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setAsked({ other: true })}>
          + Another vaccine
        </button>
        <button type="button" className="btn btn-secondary" disabled={!rows.length && !given.length} onClick={() => void print()}>
          Print card
        </button>
      </div>

      {needsBirth && (
        <p className="vc-note" role="status">
          Due dates need the date of birth.{" "}
          <button type="button" className="pt-link" onClick={onEditPatient}>
            Add it
          </button>
        </p>
      )}
      {cautions(p, given).map((note) => (
        <p key={note} className="vc-note is-caution" role="status">
          {note}
        </p>
      ))}
      {!rows.length && !given.length && <p className="pt-empty">No routine vaccine for this age. Record any other one with “Another vaccine”.</p>}

      {visits.map((v) => (
        <section key={v.visit} className="vc-visit">
          <h2>{v.visit}</h2>
          <ul>
            {v.rows.map((r) => (
              <li key={`${r.code}${r.dose}`} className={`is-${r.state}`}>
                <span className="vc-name">
                  {doseName(r, rows)}
                  {r.given && <small>{details(r.given)}</small>}
                </span>
                <span className="vc-state">
                  {stateText(r, near)}
                  {r.given && nexts.filter((n) => n.given.id === r.given!.id).map((n) => <small key={n.due}>{n.state === "next" ? `Next on ${day(n.due)}` : `Next was due ${day(n.due)}`}</small>)}
                </span>
                <span className="vc-act">
                  {r.given ? (
                    buttons(r.given)
                  ) : (
                    <button type="button" className="btn btn-secondary btn-sm" aria-label={`Record ${r.name}, dose ${r.dose}`} onClick={() => setAsked({ doses: [r] })}>
                      Record
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {others.length > 0 && (
        <section className="vc-visit">
          <h2>Other vaccines</h2>
          <ul>
            {others.map((g) => {
              const next = nexts.find((n) => n.given.id === g.id);
              return (
                <li key={g.id} className={next ? `is-${next.state}` : "is-given"}>
                  <span className="vc-name">
                    {g.dose ? `${g.name} ${g.dose}` : g.name}
                    <small>{details(g)}</small>
                  </span>
                  <span className="vc-state">
                    {g.givenOn ? `Given ${day(g.givenOn)}` : "Given, date not known"}
                    {next && <small>{next.state === "next" ? `Next on ${day(next.due)}` : `Next was due ${day(next.due)}`}</small>}
                  </span>
                  <span className="vc-act">{buttons(g)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {rows.length > 0 && <small>The dates follow the Bangladesh EPI schedule as of January 2027 and are a guide. For a late dose or a new EPI card, your own judgement comes first.</small>}

      {asked && (
        <DoseDialog
          asked={asked}
          person={p}
          onClose={() => setAsked(null)}
          onSave={async (items) => {
            show(await recordVaccines(p.id, items));
            setAsked(null);
            toast(items.length > 1 ? `${items.length} doses recorded` : `${items[0].name} recorded`, "ok");
          }}
          onChange={async (id, d) => {
            show(await changeVaccine(id, d));
            setAsked(null);
          }}
        />
      )}
    </div>
  );
}

function stateText(r: Row, near: string): string {
  if (r.given) return r.given.givenOn ? `Given ${day(r.given.givenOn)}` : "Given, date not known";
  if (r.state === "waits") return `After dose ${r.dose - 1}`;
  if (!r.due) return "Not recorded";
  return r.state === "next" ? `Due ${near}${day(r.due)}` : r.state === "late" ? `Late: was due ${near}${day(r.due)}` : `Due now (${near}${day(r.due)})`;
}
