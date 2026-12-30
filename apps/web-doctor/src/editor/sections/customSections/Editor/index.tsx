import { observer } from "mobx-react-lite";
import { useState, type FormEvent } from "react";
import { RowGrip, SortableList, SortableRow } from "../../../../components/Sortable";
import { itemId } from "../../shared/itemId";
import { NoteInput } from "../../shared/NoteInput";
import { Planned } from "../../shared/Planned";
import type { SectionEditorProps } from "../../types";
import { customItems, type CustomSectionDef } from "../model";

/**
 * Editor for one custom section: type a line and press Enter to add it.
 * Suggestions from the doctor's own items and groups come with E-03/E-04.
 */
export function makeCustomSectionEditor(def: CustomSectionDef) {
  const CustomSectionEditor = observer(function CustomSectionEditor({ doc }: SectionEditorProps) {
    const [text, setText] = useState("");
    const items = customItems(doc.content, def.id);
    const add = (e: FormEvent) => {
      e.preventDefault();
      if (!text.trim()) return;
      doc.addCustomItem(def.id, text);
      setText("");
    };
    return (
      <div className="rxe-panel-stack">
        <form className="rxe-search" onSubmit={add}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Add to ${def.title}…`} aria-label={`Add to ${def.title}`} />
        </form>
        {items.length === 0 ? (
          <p className="rxe-muted rxe-panel-empty">Nothing added yet.</p>
        ) : (
          <SortableList ids={items.map(itemId)} onMove={(from, to) => doc.reorderCustom(def.id, from, to)}>
            <ul className="rxe-rows">
              {items.map((it, i) => (
                <SortableRow key={itemId(it)} id={itemId(it)} name={it.label} className="rxe-row is-item">
                  <RowGrip />
                  <div className="rxe-row-cells">
                    <span className="rxe-row-name">{it.label}</span>
                    <div className="rxe-row-note">
                      <NoteInput compact label={`Note for ${it.label}`} placeholder="Add note" value={it.note} onSave={(note) => doc.updateCustomItem(def.id, i, { note: note || undefined })} />
                    </div>
                  </div>
                  <button type="button" className="rxe-icon-btn is-remove" aria-label={`Remove ${it.label}`} title="Remove" onClick={() => doc.removeCustomItem(def.id, i)}>
                    ×
                  </button>
                </SortableRow>
              ))}
            </ul>
          </SortableList>
        )}
        <Planned task="E-03">Suggestions from your earlier entries.</Planned>
      </div>
    );
  });
  return CustomSectionEditor;
}
