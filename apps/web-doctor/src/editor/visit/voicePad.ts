import { profileLists } from "../components/ProfileListCard";
import { editorSpecialty } from "../sections/specialties/doctorSpecialty";
import { formsFor, type FormSection } from "../sections/specialties/forms";
import { cachedDefaultProfile } from "../../print-profiles/api";
import { builtInConfig } from "../../print-profiles/defaults";
import type { PrintProfileConfig } from "../../print-profiles/types";
import type { RxContentV2 } from "../content";

const FORM_SECTIONS: FormSection[] = ["hx", "oe", "plan", "dx", "glass", "diet"];

export type VoicePadHint = { id: string; title: string };

/** Custom list titles and specialty form titles the voice parser can match. */
export function voicePadHints(opts: {
  chamberId?: string | null;
  specialty?: string | null;
  profile?: PrintProfileConfig;
  content?: Pick<RxContentV2, "specialty">;
}): { lists: VoicePadHint[]; forms: VoicePadHint[] } {
  const profile = opts.profile ?? cachedDefaultProfile(opts.chamberId)?.config ?? builtInConfig();
  const specialty = editorSpecialty(opts.specialty);
  const content = opts.content ?? {};
  const forms = FORM_SECTIONS.flatMap((section) => formsFor(section, specialty, content)).map((f) => ({ id: f.id, title: f.title }));
  const seen = new Set<string>();
  return {
    lists: profileLists(profile).map((l) => ({ id: l.id, title: l.title })),
    forms: forms.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true))),
  };
}
