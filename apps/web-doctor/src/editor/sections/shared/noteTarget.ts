import type { ItemOf, ListKey, RxDocument } from "../../store/RxDocument";
import type { NoteTarget } from "./NoteMenu";
import type { Suggestion } from "./recentTerms";

/** Notes of a plain list section, for its suggestion box. `make` and `add` are what picking a suggestion does. */
export function noteTarget<K extends ListKey>(doc: RxDocument, key: K, section: string, make: (s: Suggestion) => ItemOf<K>, add: (s: Suggestion) => number): NoteTarget {
  return {
    section,
    item: (s) => s.label,
    read: (s) => (doc.findItem(key, make(s)) as { note?: string } | undefined)?.note,
    write: (s, note) => doc.updateItem(key, add(s), { note: note || undefined } as Partial<ItemOf<K>>),
  };
}
