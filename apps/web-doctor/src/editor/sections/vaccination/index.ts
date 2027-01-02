import type { CoreSectionModule } from "../types";
import { VaccinationEditor } from "./Editor";
import { formatVaccination } from "./format";
import { vaccinationDef } from "./meta";
import { countVax } from "./model";

export const vaccination: CoreSectionModule = {
  def: vaccinationDef,
  format: formatVaccination,
  count: countVax,
  Editor: VaccinationEditor,
};
