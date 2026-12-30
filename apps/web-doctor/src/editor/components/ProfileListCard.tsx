import { observer } from "mobx-react-lite";
import { useState, type FormEvent } from "react";
import { RowGrip, SortableList, SortableRow } from "../../components/Sortable";
import { splitNote } from "../../print-profiles/render";
import type { PrintProfileConfig } from "../../print-profiles/types";
import { customItems } from "../sections/customSections";
import { itemId } from "../sections/shared/itemId";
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

/**
 * One of the doctor's own list sections on the pad: items with an optional
 * note, typed as "Item, note" and added with Enter, like they print. Dragged by the dots.
 */
export const ProfileListCard = observer(function ProfileListCard({ list }: { list: ProfileList }) {
  const { doc } = useEditor();
  const [text, setText] = useState("");
  const items = customItems(doc.content, list.id);
  const headingId = `rxe-h-list-${list.id}`;

  const add = (e: FormEvent) => {
    e.preventDefault();
    const [label, note] = splitNote(text.trim());
    if (!label.trim()) return;
    doc.addCustomItem(list.id, label, note);
    setText("");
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

        <form className="rxe-search rxe-list-add" onSubmit={add}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Item, note, then Enter"
            aria-label={`Add to ${list.title}: item, then a comma and a note`}
          />
        </form>
      </div>
    </section>
  );
});
