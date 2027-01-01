import { observer } from "mobx-react-lite";
import { customSectionKey } from "../../doctorData/notes";
import { RowGrip, SortableList, SortableRow } from "../../components/Sortable";
import { splitNote } from "../../print-profiles/render";
import type { PrintProfileConfig } from "../../print-profiles/types";
import { customItems } from "../sections/customSections";
import { AddBox } from "../sections/shared/AddBox";
import { itemId } from "../sections/shared/itemId";
import type { Suggestion } from "../sections/shared/recentTerms";
import { useEditor } from "../store/context";
import { ClearButton } from "./SectionCard";

/** A list section the doctor made in their print profile (Body → "+ List section"). */
export type ProfileList = { id: string; title: string; column: 0 | 1 };

/**
 * The list sections of a print profile, in print order.
 * Items typed into them are saved on the prescription under the section id,
 * so the profile prints them where the doctor placed the section.
 */
export function profileLists({ body }: PrintProfileConfig): ProfileList[] {
  return body.sections.filter((s) => s.kind === "list" && s.show).map((s) => ({ id: s.id, title: s.title || "Notes", column: body.columns === 2 ? s.column : 0 }));
}

/** What a suggestion adds. Only typed text is split: a remembered item may have a comma of its own. */
const parts = (s: Suggestion & { typed?: boolean }) => (s.typed ? splitNote(s.label.trim()) : [s.label.trim(), ""]);
const NO_COMMON: Suggestion[] = [];
const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * One of the doctor's own list sections on the pad: items with an optional
 * note, typed as "Item, note" and added with Enter, like they print. Dragged by the dots.
 * Items used here before are suggested (doctorData/learn.ts).
 */
export const ProfileListCard = observer(function ProfileListCard({ list }: { list: ProfileList }) {
  const { doc } = useEditor();
  const items = customItems(doc.content, list.id);
  const headingId = `rxe-h-list-${list.id}`;

  const section = customSectionKey(list.title);
  const indexOf = (s: Suggestion) => items.findIndex((it) => sameLabel(it.label, parts(s)[0]));
  /** Adds the item, or changes the note of the one already here. */
  const write = (s: Suggestion, note: string) => {
    const i = indexOf(s);
    if (i < 0) doc.addCustomItem(list.id, parts(s)[0], note);
    else doc.updateCustomItem(list.id, i, { note: note || undefined });
  };
  const add = (s: Suggestion) => {
    const [, note] = parts(s);
    if (note || indexOf(s) < 0) write(s, note);
  };
  const remove = (s: Suggestion) => {
    const i = indexOf(s);
    if (i >= 0) doc.removeCustomItem(list.id, i);
  };

  return (
    <section className={`rxe-section${items.length === 0 ? " is-empty" : ""}`} aria-labelledby={headingId} data-section={`custom:${list.id}`}>
      <div className="rxe-paper">
        <h2 id={headingId} className="rxe-section-title is-plain">
          <span className="rxe-section-name">{list.title}</span>
          {items.length > 0 && <ClearButton title={list.title} onClick={() => doc.clearCustomSection(list.id, list.title)} />}
        </h2>

        {items.length > 0 && (
          <div className="rxe-section-body">
            <div className="rxe-group">
              <SortableList ids={items.map(itemId)} onMove={(from, to) => doc.reorderCustom(list.id, from, to)}>
                {items.map((it, i) => (
                  <SortableRow key={itemId(it)} id={itemId(it)} name={it.label} as="div" className="rxe-line-row">
                    <RowGrip />
                    <span className="rxe-line">
                      <span className="rxe-bullet" aria-hidden="true" />
                      <span className="rxe-line-main">
                        <span className="rxe-line-text">{it.label}</span>
                        {it.note && <span className="rxe-line-sub is-note">{it.note}</span>}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="rxe-line-x"
                      aria-label={`Remove ${it.label}`}
                      title={`Remove ${it.label}`}
                      onClick={() => doc.removeCustomItem(list.id, i)}
                    >
                      ✕
                    </button>
                  </SortableRow>
                ))}
              </SortableList>
            </div>
          </div>
        )}

        <div className="rxe-list-add">
          <AddBox
            recentKey={section}
            common={NO_COMMON}
            placeholder="Item, note, then Enter"
            label={`Add to ${list.title}: item, then a comma and a note`}
            chips={false}
            autoFocus={false}
            added={items.map((it) => it.label)}
            onAdd={add}
            onRemove={remove}
            notes={{ section, item: (s) => parts(s)[0], read: (s) => items[indexOf(s)]?.note, write }}
          />
        </div>
      </div>
    </section>
  );
});
