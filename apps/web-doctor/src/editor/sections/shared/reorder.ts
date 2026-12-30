/** Moving an item within its list by dragging (pure, see reorder.test.ts). */

/** A copy with the item at `from` moved to `to`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || to < 0 || from >= out.length || to >= out.length) return out;
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/**
 * Where the item at `index` is after a move. `slots` are the places in the
 * section's list that the visible list fills: a sub-list (History → Family)
 * may have other items between them, and those stay where they are.
 */
export function movedIndex(slots: readonly number[], from: number, to: number, index: number): number {
  const at = moved(slots, from, to).indexOf(index);
  return at < 0 ? index : slots[at];
}
