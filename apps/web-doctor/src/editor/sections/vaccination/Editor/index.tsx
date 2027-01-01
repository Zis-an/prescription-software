import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState } from "react";
import { listVaccines } from "../../../../patients/vaccines/api";
import { cautions, type Given, type Person, type Row } from "../../../../patients/vaccines/schedule";
import type { VaxItem } from "../../../content";
import { useEditor } from "../../../store/context";
import { AddBox } from "../../shared/AddBox";
import { ItemRows } from "../../shared/ItemRows";
import { dateDmy, todayIso } from "../../shared/padFormat";
import { DateCell } from "../../shared/PickInput";
import type { Suggestion } from "../../shared/recentTerms";
import type { SectionEditorProps } from "../../types";
import { formatVaccination } from "../format";
import { newVax, offered, setGiven, VAX_NAMES, vaxName, vaxOfRow } from "../model";

const NAMES: Suggestion[] = VAX_NAMES.map((label) => ({ label }));
const NOBODY: Person = { sex: "" };
const when = (r: Row) => (r.state === "late" ? "late" : r.state === "now" ? "due" : r.due ? dateDmy(r.due) : "not recorded");

/**
 * Vaccination: this patient's due vaccines to click, or any other by name.
 * Each is advised, or given on a day. Signing saves the given ones in the
 * patient's Immunisation record.
 */
export const VaccinationEditor = observer(function VaccinationEditor(props: SectionEditorProps) {
  const { doc, ui } = props;
  const { visit } = useEditor();
  const today = todayIso();
  const patient = visit.patient;
  const person: Person = patient ?? NOBODY;
  const savedId = visit.saved?.id;
  const [record, setRecord] = useState<{ of: string; given: Given[] | null } | null>(null);
  const patientId = patient?.id;
  useEffect(() => {
    if (!patientId) return;
    let live = true;
    listVaccines(patientId).then(
      (given) => live && setRecord({ of: patientId, given }),
      () => live && setRecord({ of: patientId, given: null }),
    );
    return () => {
      live = false;
    };
  }, [patientId, savedId]);

  const mine = record && record.of === patientId ? record : null;
  const given = mine?.given ?? null;
  const rows = given ? offered(person, given, doc.content.vax, today) : [];
  const notes = useMemo(() => (given ? cautions(person, given) : []), [given, person]);

  const put = (it: VaxItem) => {
    const i = doc.addItem("vax", it);
    ui.open("vax", "list", i);
    return i;
  };
  return (
    <div className="rxe-panel-stack">
      {mine && !given && <p className="rxe-muted">The vaccine record could not be loaded, so due vaccines are not shown. You can still type a vaccine.</p>}
      {rows.length > 0 && (
        <div className="rxe-quick">
          <span className="rxe-quick-label">For this patient</span>
          <div className="rxe-chips">
            {rows.map((r) => (
              <button key={`${r.code}${r.dose}`} type="button" className="rxe-chip rxe-vax-chip" onClick={() => put(vaxOfRow(r))}>
                + {vaxName({ label: r.name, code: r.code, dose: r.dose })} <small className={`is-${r.state}`}>{when(r)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {notes.map((n) => (
        <p key={n} className="rxe-hint">
          {n}
        </p>
      ))}
      <AddBox
        recentKey="vax"
        added={doc.content.vax.filter((x) => !x.code).map((x) => x.label)}
        common={NAMES}
        chips={false}
        placeholder="Type a vaccine, e.g. influenza, and press Enter"
        onAdd={(s) => put(newVax(s.label, given ?? [], doc.content.vax))}
      />
      <ItemRows
        {...props}
        format={formatVaccination}
        listKey="vax"
        row={(i) => {
          const it = doc.content.vax[i];
          const set = (patch: Partial<VaxItem>) => doc.updateItem("vax", i, patch);
          const name = vaxName(it);
          const isGiven = it.status === "given";
          const text = (key: "brand" | "batchNo", label: string, max: number) => (
            <input className="rxe-input rxe-vax-text" aria-label={`${label} of ${name}`} placeholder={label} maxLength={max} autoComplete="off" value={it[key] ?? ""} onChange={(e) => set({ [key]: e.target.value || undefined })} />
          );
          return {
            label: name,
            fields: (
              <>
                <span className="rxe-vax-state" role="group" aria-label={`${name}: advised or given`}>
                  <button type="button" className={`rxe-chip${isGiven ? "" : " is-on"}`} aria-pressed={!isGiven} onClick={() => isGiven && set(setGiven(it, null, person))}>
                    Advised
                  </button>
                  <button type="button" className={`rxe-chip${isGiven ? " is-on" : ""}`} aria-pressed={isGiven} onClick={() => !isGiven && set(setGiven(it, today, person))}>
                    {isGiven && it.date !== today ? "Given" : "Given today"}
                  </button>
                </span>
                {isGiven ? (
                  <>
                    {/* A day that has not come cannot be a given dose. */}
                    <DateCell label={`${name} given on`} value={it.date} onChange={(d) => d && d <= today && set(setGiven(it, d, person))} />
                    {text("brand", "Brand", 120)}
                    {text("batchNo", "Batch", 60)}
                  </>
                ) : (
                  <DateCell label={`${name} due on`} value={it.date} onChange={(date) => set({ date })} />
                )}
              </>
            ),
            note: { section: "vax", item: it.label, value: it.note, onSave: (note) => set({ note: note || undefined }) },
          };
        }}
      />
      {doc.content.vax.some((x) => x.status === "given") && <p className="rxe-hint">When you save the prescription, the given vaccines are also saved in the patient's Immunisation tab.</p>}
    </div>
  );
});
