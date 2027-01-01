/** The doctor's own order of templates, and the ones they hid (pure). Kept as terms of the section "tpl", by template id. */

import { isHiddenByDoctor, placeOf, type DoctorItem } from "../doctorData/itemRules.ts";

export const TEMPLATE_SECTION = "tpl";
export const templateKey = (id: string) => `${TEMPLATE_SECTION}|${id}`;

/** Placed templates first, in the doctor's order; the others stay as given. Hidden ones are left out. */
export function arrangeTemplates<T extends { id: string }>(list: readonly T[], saved: (key: string) => DoctorItem | undefined): T[] {
  return list
    .map((t) => ({ t, it: saved(templateKey(t.id)) }))
    .filter(({ it }) => !it || !isHiddenByDoctor(it))
    .map(({ t, it }, i) => ({ t, i, place: (it && placeOf(it)) ?? Infinity }))
    .sort((a, b) => (a.place === b.place ? a.i - b.i : a.place - b.place))
    .map((x) => x.t);
}
