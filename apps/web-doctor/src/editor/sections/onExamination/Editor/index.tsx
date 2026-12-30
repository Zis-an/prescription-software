import { observer } from "mobx-react-lite";
import { useCatalog } from "../../../../catalog/catalog";
import type { TermSection } from "../../../../catalog/search";
import { useLocale } from "../../../../lib/i18n";
import { AddBox } from "../../shared/AddBox";
import { noteTarget } from "../../shared/noteTarget";
import { removeListed } from "../../shared/removeListed";
import { ItemRows } from "../../shared/ItemRows";
import { fixedOptions, PickInput } from "../../shared/PickInput";
import { TeethPicker } from "../../specialties/dentistry/TeethPicker";
import type { Suggestion } from "../../shared/recentTerms";
import type { SectionEditorProps } from "../../types";
import { formatOnExamination } from "../format";
import { newFinding } from "../model";
import { OE_COMMON, OE_VALUES } from "../suggestions";
import { parseCalcTermId } from "../calc";
import { CalcRow } from "./CalcRow";
import { VitalsGrid } from "./VitalsGrid";

/** Catalogue sections suggested here (presets from the platform admin). */
const CATALOG = { sections: ["oe"] as TermSection[] };

const VALUES = fixedOptions(OE_VALUES.map((v) => ({ value: v, label: v })));

/** On examination: vitals grid, then findings with a value (Anaemia: mild). */
export const OnExaminationEditor = observer(function OnExaminationEditor(props: SectionEditorProps) {
  const { doc, ui } = props;
  const { locale } = useLocale();
  const { index } = useCatalog();
  const make = (s: Suggestion) => newFinding(s.label);
  const add = (s: Suggestion) => {
    const i = doc.addItem("oe", make(s));
    ui.open("oe", "list", i);
    return i;
  };
  return (
    <div className="rxe-panel-stack">
      <VitalsGrid {...props} />
      <CalcRow {...props} />
      <AddBox
        recentKey="oe"
        added={doc.content.oe.findings.map((x) => x.label)}
        catalog={CATALOG}
        common={OE_COMMON}
        chipsLabel="Findings"
        autoFocus={false}
        placeholder="Type a finding, e.g. anaemia, and press Enter"
        dictate={{
          label: "Dictate examination",
          sttMode: "chrome",
          preferLang: locale === "bn" ? "bn-BD" : "en-US",
        }}
        onAdd={add}
        onRemove={(s) => removeListed(doc, ui, "oe", make(s))}
        notes={noteTarget(doc, "oe", "oe", make, add)}
      />
      <ItemRows
        {...props}
        format={formatOnExamination}
        listKey="oe"
        row={(i) => {
          const item = doc.content.oe.findings[i];
          const calc = !!parseCalcTermId(item.termId);
          const own = index?.detailsFor("oe", item.label)?.valueOptions;
          return {
            label: item.label,
            sub: calc ? `${item.value}, worked out from the vitals` : undefined,
            fields: !calc && <PickInput label="Value" value={item.value} options={own?.length ? fixedOptions(own.map((v) => ({ value: v, label: v }))) : VALUES} free onPick={(v) => doc.updateItem("oe", i, { value: v || undefined })} />,
            note: { section: "oe", item: item.label, value: item.note, onSave: (note) => doc.updateItem("oe", i, { note: note || undefined }) },
            below: <TeethPicker ui={ui} value={item.teeth} onChange={(teeth) => doc.updateItem("oe", i, { teeth })} />,
          };
        }}
      />
    </div>
  );
});
