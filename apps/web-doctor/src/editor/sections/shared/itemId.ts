/** Prescription items carry no id; each object gets one for as long as it is on screen, so a dragged row keeps its boxes and focus. */
const ids = new WeakMap<object, string>();
let next = 0;

export function itemId(item: object): string {
  let id = ids.get(item);
  if (!id) ids.set(item, (id = `i${++next}`));
  return id;
}
