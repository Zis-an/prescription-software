import { observer } from "mobx-react-lite";
import { useEffect, useRef, useState } from "react";
import type { RxLine } from "../../../content";
import type { RxDocument } from "../../../store/RxDocument";
import type { NoteMenuState } from "../../shared/NoteMenu";
import { useFloat } from "../../shared/useFloat";
import { rxLineFromPick } from "../model";
import { MedicineOptions, swapPatch, type MenuTab } from "./MedicineMenu";
import { RemarkList, type PickedMed } from "./RemarkMenu";

/**
 * The ▾ menu of a medicine in the search list: the same tabs as ☰ on its card,
 * and When & remarks. Choosing something adds the medicine first when it is
 * not in Rx; `add` returns its place there, or -1 when the doctor decided
 * against it (same generic).
 */
export const MedicineSuggestMenu = observer(function MedicineSuggestMenu({ menu, doc, name, find, add }: { menu: NoteMenuState<PickedMed>; doc: RxDocument; name: (m: PickedMed) => string; find: (m: PickedMed) => number; add: (m: PickedMed) => Promise<number> }) {
  const { of, anchor } = menu.open!;
  const [tab, setTab] = useState<MenuTab>("suggest");
  const box = useRef<HTMLDivElement>(null);
  const at = useRef<HTMLElement>(anchor);
  at.current = anchor;
  useFloat(box, at, { fit: false, alignRight: true });
  // Takes the focus from the search box, so Esc and Tab work in the menu.
  useEffect(() => box.current?.focus({ preventScroll: true }), []);

  const line: RxLine = doc.content.rx[find(of)] ?? rxLineFromPick(of);
  const change = async (patch: Partial<RxLine>) => {
    const i = await add(of);
    if (i >= 0) doc.updateItem("rx", i, { confirmed: true, ...patch });
  };

  return (
    <div
      ref={box}
      {...{ popover: "manual" }}
      role="dialog"
      aria-label={`${name(of)} options`}
      tabIndex={-1}
      className="rxe-notemenu is-medicine"
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null;
        if (to && !box.current?.contains(to)) menu.left();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          // Back to the suggestions; the panel stays.
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          menu.close();
        }
      }}
      // A click on plain text, or on a button that then goes away, must not lose the focus: Esc needs it.
      onClick={() => {
        if (document.activeElement === document.body) box.current?.focus({ preventScroll: true });
      }}
    >
      <div className="rxe-notemenu-head">
        <strong>{name(of)}</strong>
        <button type="button" className="rxe-link" onClick={menu.close}>
          Done
        </button>
      </div>
      <MedicineOptions
        doc={doc}
        line={line}
        tab={tab}
        setTab={setTab}
        close={menu.close}
        change={(patch) => void change(patch)}
        swap={(m) => {
          const i = find(of);
          if (i >= 0) doc.updateItem("rx", i, { ...swapPatch(line, m), confirmed: true });
          else void add(m);
        }}
        remarks={<RemarkList of={of} doc={doc} name={name(of)} find={find} add={add} onClose={menu.close} />}
      />
    </div>
  );
});
