/** The ready-made suggestions of each list on My items: the same the editor's suggestion boxes offer this doctor. */

import type { CatalogIndex, TermSection } from "../catalog/search";
import { ADV_COMMON } from "../editor/sections/advice/suggestions";
import { CC_COMMON, DENTAL_COMPLAINTS } from "../editor/sections/chiefComplaint/suggestions";
import { DX_COMMON } from "../editor/sections/diagnosis/suggestions";
import { foodsFor } from "../editor/sections/dietChart/foods";
import { FU_COMMON } from "../editor/sections/followUp/suggestions";
import { HX_SUBTYPES } from "../editor/sections/history/meta";
import { HX_COMMON } from "../editor/sections/history/suggestions";
import { INV_COMMON } from "../editor/sections/investigation/suggestions";
import { OE_COMMON } from "../editor/sections/onExamination/suggestions";
import { PHYSIO_COMMON } from "../editor/sections/physiotherapy/suggestions";
import { mergeSuggestions, type Suggestion } from "../editor/sections/shared/recentTerms";
import { termSuggestion } from "../editor/sections/shared/AddBox";
import { PLAN_COMMON } from "../editor/sections/treatmentPlan/suggestions";
import { VAX_NAMES } from "../editor/sections/vaccination/model";

type Source = { prefix: string; sections?: TermSection[]; subType?: string; common: Suggestion[] };

/** `offers` says which sections of some specialties this doctor uses. */
export function presetLists(index: CatalogIndex | null, offers: { physio: boolean; diet: boolean; dental: boolean }): Map<string, Suggestion[]> {
  const sources: Source[] = [
    { prefix: "rxnote", sections: ["rxnote"], common: [] },
    { prefix: "cc", sections: ["cc"], common: offers.dental ? [...CC_COMMON, ...DENTAL_COMPLAINTS] : CC_COMMON },
    // Drug history is searched in the medicine list.
    ...HX_SUBTYPES.filter((t) => t.key !== "drug").map((t): Source =>
      t.key === "investigation"
        ? { prefix: "hx.investigation", sections: ["inv"], common: INV_COMMON }
        : { prefix: `hx.${t.key}`, sections: ["hx"], subType: t.key, common: HX_COMMON[t.key] ?? [] },
    ),
    { prefix: "oe", sections: ["oe"], common: OE_COMMON },
    { prefix: "inv", sections: ["inv"], common: INV_COMMON },
    { prefix: "dx", sections: ["dx"], common: DX_COMMON },
    { prefix: "plan", sections: ["plan"], common: PLAN_COMMON },
    ...(offers.physio ? [{ prefix: "plan.physio", sections: ["physio"], common: PHYSIO_COMMON } satisfies Source] : []),
    ...(offers.diet ? [{ prefix: "diet", sections: ["diet"], common: foodsFor("breakfast") } satisfies Source] : []),
    { prefix: "vax", common: VAX_NAMES.map((label) => ({ label })) },
    { prefix: "adv", sections: ["adv"], common: ADV_COMMON },
    { prefix: "fu", sections: ["fu"], common: FU_COMMON },
  ];
  return new Map(
    sources.map(({ prefix, sections, subType, common }) => {
      const fromCatalog = sections && index?.hasTerms ? index.top(sections, Number.MAX_SAFE_INTEGER, subType).map(termSuggestion) : [];
      return [prefix, mergeSuggestions(fromCatalog, common)];
    }),
  );
}
