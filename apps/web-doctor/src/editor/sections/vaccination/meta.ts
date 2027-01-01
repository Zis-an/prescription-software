import type { SectionDef } from "../types";

/** Off for every doctor until they tick it in Layout. */
export const vaccinationDef: SectionDef = {
  key: "vax",
  title: "Vaccination",
  titleBn: "টিকা",
  noGroups: true,
  termSection: null,
  groupSection: null,
  catalogue: "term",
  listEditor: "generic",
  fields: [],
  defaultColumn: "right",
  hideable: true,
  visibleByDefault: false,
  legacyBlock: null,
};
