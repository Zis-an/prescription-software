import { observer } from "mobx-react-lite";
import { useRef } from "react";
import { formatSection, VITALS_LINE_INDEX, type PadLine } from "../format";
import type { Highlight } from "../content";
import { getSection, type SectionKey } from "../sections";
import { splitNote } from "../../print-profiles/render";
import { teethParts } from "../sections/specialties/dentistry/teeth";
import { TeethText } from "../sections/specialties/dentistry/TeethText";
import { PadPictures } from "../sections/specialties/pictures/PadPictures";
import { markAt, paint, segsOf } from "../sections/shared/highlight";
import type { LineTable } from "../sections/shared/padFormat";
import { useEditor } from "../store/context";
import { RxLinePopover } from "./RxLinePopover";
import { tabOfLine } from "./tabs";

/**
 * One pad section (FEATURE_PLAN §3.1): its title, which opens the editor,
 * and items that read as they print. Clicking an item opens the editor at it.
 * Observes only its own section, so edits elsewhere don't re-render it.
 */
export const SectionCard = observer(function SectionCard({ sectionKey }: { sectionKey: SectionKey }) {
  const { doc, ui } = useEditor();
  const def = getSection(sectionKey);
  const groups = formatSection(sectionKey, doc.content);
  const count = doc.count(sectionKey);
  const active = ui.isActive(sectionKey);
  const headingId = `rxe-h-${sectionKey}`;

  return (
    <section
      className={`rxe-section${active ? " is-active" : ""}${count === 0 ? " is-empty" : ""}`}
      aria-labelledby={headingId}
      data-section={sectionKey}
    >
      <div className="rxe-paper">
        <h2 id={headingId} className="rxe-section-title">
          <button
            type="button"
            className="rxe-section-open"
            aria-label={sectionKey === "rx" ? "Rx, add medicine" : `${def.title}, add`}
            aria-keyshortcuts={def.shortcut ? `Alt+${def.shortcut}` : undefined}
            title={def.shortcut ? `${def.title} (Alt ${def.shortcut})` : def.title}
            onClick={() => ui.open(sectionKey, "list")}
          >
            <span className="rxe-section-name">{sectionKey === "rx" ? "℞" : def.title}</span>
            {sectionKey === "rx" ? (
              <span className="rxe-add-med">+ Medicine</span>
            ) : (
              <span className="rxe-plus" aria-hidden="true">
                +
              </span>
            )}
          </button>
          {count > 0 && (
            <ClearButton
              title={def.title}
              onClick={() => {
                doc.clearSection(sectionKey);
                ui.sectionCleared(sectionKey);
              }}
            />
          )}
        </h2>

        {groups.some((g) => g.lines.length > 0) && (
          <div className="rxe-section-body">
            {groups.map((g, gi) => (
              <div key={g.label ?? gi} className="rxe-group">
                {g.label && <div className="rxe-group-label">{g.label}</div>}
                {g.lines.map((line) => (
                  <PadLineButton
                    key={line.index}
                    line={line}
                    split={NOTED.has(sectionKey) && line.index !== VITALS_LINE_INDEX}
                    marks={markAt(sectionKey, doc.content, line.index)}
                    rxNote={sectionKey === "rx" ? doc.content.rx[line.index]?.note : undefined}
                    highlighted={ui.isHighlighted(sectionKey, line.index)}
                    // A medicine opens in place, under its line (DigitalRx); other sections open their panel.
                    onOpen={() => (sectionKey === "rx" && line.index >= 0 ? ui.openRxLine(line.index) : ui.open(sectionKey, tabOfLine(sectionKey, line.index, doc.content), line.index))}
                    inPlace={sectionKey === "rx" && ui.rxLine === line.index}
                    onRemove={() => {
                      doc.removePadLine(sectionKey, line.index);
                      ui.itemRemoved(sectionKey, line.index);
                    }}
                    removeLabel={removeLabel(sectionKey, line)}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
        {sectionKey === "oe" && <PadPictures />}
      </div>
    </section>
  );
});

/** Sections whose lines print as an item and its note: "Chest pain, 2 days". */
const NOTED = new Set<SectionKey>(["cc", "hx", "oe", "inv", "dx", "adv", "plan"]);

/** The words of a line, with what follows the item in the note style, as print splits it. */
function LineText({ text, split }: { text: string; split: boolean }) {
  const [, note] = split && typeof teethParts(text)[0] === "string" && teethParts(text).length === 1 ? splitNote(text) : [text, ""];
  if (!note) return <TeethText text={text} />;
  return (
    <>
      {text.slice(0, -note.length)}
      <span className="rxe-line-note">{note}</span>
    </>
  );
}

/** Empties the whole section. Undo is in the bar at the bottom. */
export function ClearButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button type="button" className="rxe-clear" aria-label={`Clear all of ${title}`} title={`Clear all of ${title}`} onClick={onClick}>
      ✕
    </button>
  );
}

/** What the remove button says for a line: the vitals line and follow-up clear, items remove. */
function removeLabel(key: SectionKey, line: PadLine): string {
  if (key === "oe" && line.index === VITALS_LINE_INDEX) return "Clear vitals";
  if (key === "fu") return "Clear follow-up";
  return `Remove ${line.text}`;
}

function PadLineButton({
  line,
  split,
  marks,
  rxNote,
  highlighted,
  onOpen,
  inPlace,
  onRemove,
  removeLabel: label,
}: {
  line: PadLine;
  /** The text is an item and its note. */
  split: boolean;
  marks?: Highlight;
  /** A medicine's remarks: they read inside its dose line. */
  rxNote?: string;
  highlighted: boolean;
  onOpen: () => void;
  /** This Rx line's card is open in a popover under it. */
  inPlace?: boolean;
  onRemove: () => void;
  removeLabel: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <div className={`rxe-line-row${highlighted ? " is-highlighted" : ""}`}>
    <button
      ref={ref}
      type="button"
      className={`rxe-line${highlighted ? " is-highlighted" : ""}`}
      onClick={onOpen}
    >
      {!line.table && <span className="rxe-bullet" aria-hidden="true" />}
      <span className="rxe-line-main">
        {line.table ? <PowerTable table={line.table} /> : <span className="rxe-line-text"><span className={marks?.name ? "rxe-hl" : undefined} style={{ background: marks?.name }}><LineText text={line.text} split={split} /></span></span>}
        {line.sub?.map((s, i) => (
          <span key={i} className={`rxe-line-sub is-${s.kind}`} lang={s.kind === "sig" ? "bn" : undefined}>
            {paint(s.text, s.kind === "note" ? segsOf(s.text, marks, "", s.text) : i === 0 ? segsOf(s.text, { note: marks?.note }, "", rxNote) : undefined).map((x, j) =>
              x.color ? (
                <span key={j} className="rxe-hl" style={{ background: x.color }}>
                  {x.text}
                </span>
              ) : (
                x.text
              ),
            )}
          </span>
        ))}
      </span>
      {line.aside && <span className={`rxe-aside tone-${line.aside.tone}`}>{line.aside.text}</span>}
    </button>
    <button type="button" className="rxe-line-x" aria-label={label} title={label} onClick={onRemove}>
      ✕
    </button>
    {inPlace && <RxLinePopover anchor={ref} index={line.index} />}
    </div>
  );
}

/** A line that reads as a table (glasses). It sits in a button, so it is spans, not a real table; the words are read out. */
function PowerTable({ table }: { table: LineTable }) {
  return (
    <span className="rxe-line-table" style={{ gridTemplateColumns: `auto repeat(${table.heads.length - 1}, 1fr)` }}>
      {[table.heads, ...table.rows].flatMap((r, i) => r.map((cell, j) => <span key={`${i}.${j}`} className={i === 0 || j === 0 ? "is-head" : ""}>{cell}</span>))}
    </span>
  );
}
