import type { EditorUi } from "../../store/EditorUi";
import type { ItemOf, ListKey, RxDocument } from "../../store/RxDocument";

/** Takes an item out of its section, found as `addItem` finds a repeat. */
export function removeListed<K extends ListKey>(doc: RxDocument, ui: EditorUi, key: K, item: ItemOf<K>) {
  const at = doc.indexOf(key, item);
  if (at < 0) return;
  doc.removeItem(key, at);
  ui.itemRemoved(key, at);
}
