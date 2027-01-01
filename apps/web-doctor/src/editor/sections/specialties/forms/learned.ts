/**
 * Which specialty fields the editor remembers and suggests again (pure).
 *
 * A list, not a rule: most text here is a measurement, a date, a dose or a fact
 * about one patient ("Married for", "Age of last child") and must not be offered
 * for another. Add a field only when its words are findings a doctor repeats.
 */
import type { RxContentV2 } from "../../../content.ts";
import type { FormField, SpecialtyForm } from "./types.ts";

/** Form id → fields, without the R / L or the repeat number in their id. */
export const LEARNED_FIELDS: Readonly<Record<string, readonly string[]>> = {
  "breast-exam": ["consistency", "margin", "mobility", "skin", "nippleNote", "nodeNote", "note"],
  "cardiac-exam": ["jvpNote", "lungNote", "apex", "murmur", "rs", "gs", "cns"],
  "child-exam": ["developmentNote"],
  "child-history": ["deliveryNote", "feeding", "illness"],
  "ent-exam": ["larynxNote", "drumNote", "tonsilsNote", "septumNote", "thyroidNote"],
  "eye-exam": ["lid", "conj", "cornea", "ac", "iris", "pupil", "lens", "fundus", "motility", "angle", "angleAfter", "posterior"],
  "gyne-exam": ["cervix", "paUterusNote", "lump", "speculum", "bmUterusNote", "fornices", "woundNote", "thyroid", "breasts", "heart", "lungs"],
  "gyne-history": ["mcNote"],
  "oncology-exam": ["consistency", "margin", "mobility", "skin", "massNote"],
  "oncology-history": ["finding", "type"],
  "rheumatology-exam": ["joints"],
  "surgery-exam": ["abdomen", "perRectal"],
  "vascular-exam": ["skin", "note"],
};

/** The field without its side or repeat: "lidR" and "lidL" share what was typed. */
const baseId = (f: FormField) => f.part ?? (f.side ? f.id.slice(0, -1) : f.id);

/** Where a field's texts are kept: a note section of its own. Undefined when it is not remembered. */
export function learnedAt(formId: string, f: FormField): { section: string; item: string } | undefined {
  const base = baseId(f);
  return LEARNED_FIELDS[formId]?.includes(base) ? { section: `form.${formId}.${base}`, item: f.label } : undefined;
}

/** `whole`: one value of a dropdown, not notes joined with commas. */
export type FormText = { section: string; item: string; text: string; whole: boolean };

/** What the doctor typed in the remembered fields. A dropdown's own choices are not news. */
export function formTexts(c: Pick<RxContentV2, "specialty">, forms: readonly SpecialtyForm[]): FormText[] {
  return forms.flatMap((form) => {
    const sheet = c.specialty?.[form.id];
    if (!sheet) return [];
    return form.blocks.flatMap((b) => b.fields).flatMap((f) => {
      const text = sheet[f.id]?.trim();
      const at = learnedAt(form.id, f);
      if (!text || !at || f.options?.some((o) => o.toLowerCase() === text.toLowerCase())) return [];
      return [{ ...at, text, whole: f.kind === "pick" }];
    });
  });
}
