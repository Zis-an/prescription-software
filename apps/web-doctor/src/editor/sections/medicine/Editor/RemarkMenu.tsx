import { observer } from "mobx-react-lite";
import { useMemo, useRef, useState } from "react";
import { useCatalog } from "../../../../catalog/catalog";
import { useItemsVersion } from "../../../../doctorData/items";
import type { RxLine } from "../../../content";
import type { RxDocument } from "../../../store/RxDocument";
import { NoteMenu, type NoteMenuState } from "../../shared/NoteMenu";
import { rankTerms } from "../../shared/rankTerms";
import { loadRecent, mergeSuggestions } from "../../shared/recentTerms";
import { RX_TIMING } from "../meta";
import { joinRemarks, remarkKey, splitRemarks, timingOf } from "../remarks";
import { splitTimings, timingBn, toggleTiming } from "../timing";

type Med = { brand: string; strength: string };

/** What the Rx line holds, as the search list shows it: "খাবার পরে, প্রচুর পানি খাবেন". */
export const remarkText = (line: RxLine | undefined): string | undefined => (line ? [timingBn(line.timing), line.note].filter(Boolean).join(", ") : "") || undefined;

/**
 * When and remarks for a medicine in the search list, as in its card: tick
 * several or type one. The first adds the medicine; `add` returns its place in
 * Rx, or -1 when the doctor decided against it (same generic).
 */
export const RemarkMenu = observer(function RemarkMenu<T extends Med>({ menu, doc, name, find, add }: { menu: NoteMenuState<T>; doc: RxDocument; name: (m: T) => string; find: (m: T) => number; add: (m: T) => Promise<number> }) {
  const { of, anchor } = menu.open!;
  const { index: catalog } = useCatalog();
  const itemsVersion = useItemsVersion();
  const own = useMemo(() => loadRecent("rxnote"), [itemsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const adding = useRef(false);
  const line = doc.content.rx[find(of)] as RxLine | undefined;
  /** Remarks typed here or on the line already: listed, so they can be unticked. */
  const [typed, setTyped] = useState<string[]>(() => splitRemarks(line?.note).filter((r) => !timingOf(r)));

  const toggle = async (note: string) => {
    if (adding.current) return;
    adding.current = true;
    const at = await add(of).finally(() => (adding.current = false));
    const l = doc.content.rx[at];
    if (!l) return;
    const timing = timingOf(note);
    if (timing) return doc.updateItem("rx", at, { timing: toggleTiming(l.timing, timing) });
    const chosen = splitRemarks(l.note);
    const has = chosen.find((c) => remarkKey(c) === remarkKey(note));
    if (!has) setTyped((t) => (t.some((x) => remarkKey(x) === remarkKey(note)) ? t : [...t, note]));
    doc.updateItem("rx", at, { note: joinRemarks(has ? chosen.filter((c) => c !== has) : [...chosen, note.trim()]) });
  };

  return (
    <NoteMenu
      name={name(of)}
      anchor={anchor}
      onClose={menu.close}
      onLeft={menu.left}
      choices={{
        groups: (q) => {
          const k = remarkKey(q);
          const seen = new Set<string>();
          const fresh = (list: string[]) =>
            list.filter((r) => {
              const key = remarkKey(r);
              return !timingOf(r) && !seen.has(key) && seen.add(key);
            });
          const mine = [...typed.map((label) => ({ label })), ...own];
          const presets = (catalog?.search(["rxnote"], q, 40) ?? []).map((t) => ({ label: t.label }));
          return [
            { head: "When", notes: RX_TIMING.filter((t) => !k || remarkKey(t.labelBn!).includes(k) || t.label.toLowerCase().includes(k)).map((t) => t.labelBn!) },
            { head: "Remarks", notes: fresh((q ? rankTerms(mine, presets, q) : mergeSuggestions(mine, presets).slice(0, 40)).map((s) => s.label)) },
          ];
        },
        isOn: (note) => {
          const timing = timingOf(note);
          return timing ? splitTimings(line?.timing ?? "").includes(timing) : splitRemarks(line?.note).some((c) => remarkKey(c) === remarkKey(note));
        },
        toggle: (note) => void toggle(note),
      }}
    />
  );
}) as <T extends Med>(p: { menu: NoteMenuState<T>; doc: RxDocument; name: (m: T) => string; find: (m: T) => number; add: (m: T) => Promise<number> }) => React.ReactNode;
