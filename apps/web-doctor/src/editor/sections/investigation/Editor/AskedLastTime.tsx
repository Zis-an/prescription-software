import { observer } from "mobx-react-lite";
import { useEditor } from "../../../store/context";
import type { RxContentV2 } from "../../../content";
import type { VisitStore } from "../../../store/VisitStore";
import { shortDate } from "../../../visit/pastVisit";
import { testsStillWanted } from "../../followUp/model";
import { todayIso } from "../../shared/padFormat";
import { newInvestigation } from "../model";

/** The tests the last visit asked for by now and this prescription does not have. A prescription of today asks for a later day. */
export function askedLastTime(visit: VisitStore, content: RxContentV2): { tests: string[]; day: string } | null {
  const last = visit.lastVisit;
  if (!last) return null;
  const at = new Date(last.authoredOn);
  if (!Number.isNaN(at.getTime()) && todayIso(at) === todayIso()) return null;
  const tests = testsStillWanted((last.content as Partial<RxContentV2> | undefined)?.fu?.tests, content.inv);
  return tests.length ? { tests, day: shortDate(last.authoredOn) } : null;
}

/** Offers those tests: as advised, or as reports the patient brought. */
export const AskedLastTime = observer(function AskedLastTime() {
  const { doc, visit } = useEditor();
  const asked = askedLastTime(visit, doc.content);
  if (!asked) return null;
  const add = (tests: string[], brought: boolean) => {
    for (const t of tests) doc.addItem("inv", brought ? { ...newInvestigation(t, "report"), date: todayIso() } : newInvestigation(t));
  };
  return (
    <div className="rxe-transfer" role="group" aria-label="Asked for at the last visit">
      <span className="rxe-quick-label">Asked for on {asked.day}, for this visit</span>
      <div className="rxe-chips">
        {asked.tests.map((t) => (
          <button key={t} type="button" className="rxe-chip" title="Add as advised" onClick={() => add([t], false)}>
            + {t}
          </button>
        ))}
      </div>
      <div className="rxe-chips">
        <button type="button" className="rxe-btn" onClick={() => add(asked.tests, true)}>
          Reports are here
        </button>
        <button type="button" className="rxe-btn" onClick={() => add(asked.tests, false)}>
          Not done, advise again
        </button>
      </div>
    </div>
  );
});
