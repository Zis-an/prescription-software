import { observer } from "mobx-react-lite";
import { useState } from "react";
import type { TermSection } from "../../../../catalog/search";
import { INV_COMMON } from "../../investigation/suggestions";
import { AddBox } from "../../shared/AddBox";
import type { SectionEditorProps } from "../../types";
import { testsStillWanted } from "../model";

const CATALOG = { sections: ["inv"] as TermSection[] };
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Tests to do before the next visit: printed under the follow-up date, and offered when that visit is written. */
export const NextTests = observer(function NextTests({ doc }: SectionEditorProps) {
  const tests = doc.content.fu?.tests ?? [];
  const [open, setOpen] = useState(tests.length > 0);
  const set = (next: string[]) => doc.setFollowUp({ tests: next });
  const today = testsStillWanted(
    doc.content.inv.map((i) => i.label),
    tests.map((label) => ({ label })),
  );
  if (!open && !tests.length) {
    return (
      <button type="button" className="rxe-link" title="Follow-up investigation" onClick={() => setOpen(true)}>
        + Tests before next visit
      </button>
    );
  }
  return (
    <div className="rxe-field">
      <span title="Follow-up investigation">Tests before next visit</span>
      <AddBox
        recentKey="inv"
        added={tests}
        catalog={CATALOG}
        common={INV_COMMON}
        autoFocus={!tests.length}
        placeholder="Type a test to bring next time, e.g. HbA1c"
        onAdd={(s) => !tests.some((t) => same(t, s.label)) && set([...tests, s.label])}
        onRemove={(s) => set(tests.filter((t) => !same(t, s.label)))}
      />
      {tests.length > 0 && (
        <div className="rxe-chips">
          {tests.map((t) => (
            <button key={t} type="button" className="rxe-chip is-on" title="Remove" onClick={() => set(tests.filter((x) => x !== t))}>
              {t} ×
            </button>
          ))}
        </div>
      )}
      {today.length > 0 && (
        <button type="button" className="rxe-link" onClick={() => set([...tests, ...today])}>
          Repeat the tests of this prescription ({today.length})
        </button>
      )}
    </div>
  );
});
