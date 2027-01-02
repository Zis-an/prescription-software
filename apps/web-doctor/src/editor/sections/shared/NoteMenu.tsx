import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useItemsVersion } from "../../../doctorData/items";
import { hasNote, noteOptions, noteParts, toggleNote } from "../../../doctorData/notes";
import { notesFor, notesInSection, type Suggestion } from "./recentTerms";
import { useFloat } from "./useFloat";

/** What a note menu offers for one suggestion, and what it changes. */
export type NoteChoices = {
  groups: (query: string) => { head: string; notes: string[] }[];
  isOn: (note: string) => boolean;
  /** Ticks or unticks a note; adds the item first when it is not in the section. */
  toggle: (note: string) => void;
};

/** How a suggestion box reads and writes the note of its section's items. */
export type NoteTarget<T = Suggestion> = {
  /** Section key of the doctor's notes (doctorData/learn.ts). */
  section: string;
  item: (s: T) => string;
  /** The note the item holds now; undefined when it has none or is not added. */
  read: (s: T) => string | undefined;
  /** Saves the note, adding the item first when needed. */
  write: (s: T, note: string) => void;
};

type Open<T> = { of: T; key: string; anchor: HTMLElement };

/** Which suggestion's note menu is open. The suggestion list stays open while its menu is. */
export function useNoteMenu<T>({ input, inList, onLeave }: { input: RefObject<HTMLInputElement | null>; /** Selector of what belongs to the suggestion box besides the menu. */ inList: string; onLeave: () => void }) {
  const [open, setOpen] = useState<Open<T> | null>(null);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  /** The focus is on its way back to the search box: that is not leaving. */
  const returning = useRef(false);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const el = e.target as Element;
      // The button that opened it closes it again by itself.
      if (el.closest(".rxe-notemenu, .rxe-notebtn")) return;
      setOpen(null);
      if (!el.closest(inList)) leave.current();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [open, inList]);

  return {
    open,
    toggle: (of: T, key: string, anchor: HTMLElement) => setOpen((o) => (o?.key === key && o.anchor === anchor ? null : { of, key, anchor })),
    /** Back to the search box. */
    close: () => {
      setOpen(null);
      returning.current = true;
      input.current?.focus({ preventScroll: true });
      returning.current = false;
    },
    /** The focus went elsewhere on the page. */
    left: () => {
      if (returning.current) return;
      setOpen(null);
      leave.current();
    },
  };
}

export type NoteMenuState<T> = ReturnType<typeof useNoteMenu<T>>;

/** The highlighted suggestion's note button is pressed with → at the end of the text. */
export function opensNotes(e: { key: string; currentTarget: HTMLInputElement }): boolean {
  const { value, selectionStart, selectionEnd } = e.currentTarget;
  return e.key === "ArrowRight" && selectionStart === value.length && selectionEnd === value.length;
}

/** "Note ▾" on a suggestion; `text` is the note the item already has. */
export function NoteButton<T>({ menu, of, id, name, text, short, options }: { menu: NoteMenuState<T>; of: T; id: string; name: string; text?: string; short?: boolean; /** Opens the medicine options (the tabs of the card's ☰ menu) instead of notes. */ options?: boolean }) {
  const on = menu.open?.key === id;
  return (
    <button
      type="button"
      tabIndex={short ? undefined : -1}
      className={`rxe-notebtn${text ? " is-set" : ""}${short ? " is-short" : ""}`}
      aria-haspopup="dialog"
      aria-expanded={on}
      aria-label={`${options ? "Options" : "Notes"} for ${name}`}
      title={options ? `Suggestions, similar medicines, generic, formats, remarks${short ? "" : " (→)"}` : text ? `Note: ${text}` : short ? "Add with notes" : "Add with notes (→)"}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        menu.toggle(of, id, e.currentTarget);
      }}
    >
      {short || options ? "" : "Note "}
      <span aria-hidden="true">▾</span>
    </button>
  );
}

/** Notes to tick for a suggestion, several at a time, or to type. Ticking adds the item. */
export const NoteMenu = observer(function NoteMenu({ name, anchor, choices, onClose, onLeft }: { name: string; anchor: HTMLElement; choices: NoteChoices; onClose: () => void; onLeft: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const at = useRef<HTMLElement>(anchor);
  at.current = anchor;
  useFloat(box, at, { fit: false, alignRight: true });
  return (
    <div
      ref={box}
      {...{ popover: "manual" }}
      role="dialog"
      aria-label={`Notes for ${name}`}
      className="rxe-notemenu"
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null;
        if (to && !box.current?.contains(to)) onLeft();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          // Back to the suggestions; the panel stays.
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          onClose();
        }
      }}
    >
      <div className="rxe-notemenu-head">
        <strong>{name}</strong>
        <button type="button" className="rxe-link" onClick={onClose}>
          Done
        </button>
      </div>
      <NoteList name={name} choices={choices} onClose={onClose} />
    </div>
  );
});

/** The box to type a note in and the notes to tick under it. */
export const NoteList = observer(function NoteList({ name, choices, onClose }: { name: string; choices: NoteChoices; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  // After the popover is shown: a hidden element cannot take the focus.
  useEffect(() => input.current?.focus({ preventScroll: true }), []);

  const q = query.trim();
  const groups = choices.groups(q).filter((g) => g.notes.length);
  const flat = groups.flatMap((g) => g.notes);
  const isNew = !!q && !flat.some((n) => n.toLowerCase() === q.toLowerCase());

  const pick = (note: string) => {
    choices.toggle(note);
    setQuery("");
    setCursor(-1);
    input.current?.focus({ preventScroll: true });
  };
  let n = -1;
  return (
    <>
      <input
        ref={input}
        className="rxe-input"
        value={query}
        placeholder="Type a note, or tick below"
        aria-label={`Note for ${name}`}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setCursor(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && flat.length) {
            e.preventDefault();
            setCursor((cursor + 1) % flat.length);
          } else if (e.key === "ArrowUp" && flat.length) {
            e.preventDefault();
            setCursor(cursor <= 0 ? flat.length - 1 : cursor - 1);
          } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            const known = flat.find((x) => x.toLowerCase() === q.toLowerCase());
            if (flat[cursor]) pick(flat[cursor]);
            else if (q) pick(known ?? q);
            else onClose();
          } else if (e.key === "ArrowLeft" && !query) {
            e.preventDefault();
            onClose();
          }
        }}
      />
      <div className="rxe-notemenu-list">
        {isNew && (
          <button type="button" className="rxe-notemenu-item" onClick={() => pick(q)}>
            <span className="rxe-tick" aria-hidden="true">
              +
            </span>
            <span>Add “{q}”</span>
          </button>
        )}
        {groups.map((g) => (
          <div key={g.head} role="group" aria-label={g.head}>
            <span className="rxe-notemenu-group">{g.head}</span>
            {g.notes.map((note) => {
              const i = ++n;
              const on = choices.isOn(note);
              return (
                <button key={note} type="button" role="checkbox" aria-checked={on} className={`rxe-notemenu-item${i === cursor ? " is-on" : ""}`} onClick={() => pick(note)}>
                  <span className={`rxe-tick${on ? " is-ticked" : ""}`} aria-hidden="true">
                    {on ? "✓" : ""}
                  </span>
                  <span>{note}</span>
                </button>
              );
            })}
          </div>
        ))}
        {!groups.length && !isNew && <p className="rxe-muted">No notes written here yet. Type one and press Enter.</p>}
      </div>
    </>
  );
});

/** The menu for sections with a plain note: what is written, then this doctor's notes for the item and for others here. */
export const ItemNoteMenu = observer(function ItemNoteMenu<T>({ menu, target }: { menu: NoteMenuState<T>; target: NoteTarget<T> }) {
  const { of, anchor } = menu.open!;
  const item = target.item(of);
  const { section } = target;
  const itemsVersion = useItemsVersion();
  const known = useMemo(() => ({ mine: notesFor(section, item), all: notesInSection(section) }), [section, item, itemsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = target.read(of) ?? "";
  /** Notes the item has that are not saved ones, or are typed here: listed, so they can be unticked. */
  const [typed, setTyped] = useState<string[]>(() => noteParts(text, [...known.mine, ...known.all]).filter((n) => !known.mine.includes(n) && !known.all.includes(n)));
  return (
    <NoteMenu
      name={item}
      anchor={anchor}
      onClose={menu.close}
      onLeft={menu.left}
      choices={{
        groups: (q) => {
          const options = noteOptions([...typed, ...known.mine], known.all, q, 30);
          return [
            { head: `Your notes for ${item}`, notes: options.filter((o) => o.mine).map((o) => o.note) },
            { head: "Your other notes here", notes: options.filter((o) => !o.mine).map((o) => o.note) },
          ];
        },
        isOn: (note) => hasNote(text, note),
        toggle: (note) => {
          if (!known.mine.includes(note) && !known.all.includes(note)) setTyped((t) => [note, ...t.filter((x) => x !== note)]);
          target.write(of, toggleNote(text, note));
        },
      }}
    />
  );
}) as <T>(p: { menu: NoteMenuState<T>; target: NoteTarget<T> }) => React.ReactNode;
