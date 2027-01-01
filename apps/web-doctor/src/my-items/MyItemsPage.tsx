import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { catalogBlocker, isBlocked } from "../catalog/blocklist";
import { useCatalog } from "../catalog/catalog";
import { isBoundProduct } from "../catalog/medicineOrder";
import { RowGrip, SortableList, SortableRow } from "../components/Sortable";
import { movePlaces, placeOf } from "../doctorData/itemRules";
import { deleteItems, getItem, itemsReady, listItems, pullItems, putData, restoreItems, useItemsVersion, type DoctorItem } from "../doctorData/items";
import { arrangeTemplates } from "../groups/arrange";
import { sectionLabel, useAllTemplates } from "../editor/components/groups/useTemplates";
import { offersSection, type SectionKey } from "../editor/sections";
import { editorSpecialty } from "../editor/sections/specialties/doctorSpecialty";
import { loadPrefs } from "../editor/store/editorPrefs";
import { shortDate } from "../editor/visit/pastVisit";
import { summary } from "../groups/apply";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { getOrgPublicCached, getOrgPublicVersion, subscribeOrgPublic } from "../lib/orgControls";
import { getStatus, subscribe as subscribeSync, syncOnline } from "../sync/engine";
import { catalogueRow, itemSections, medRow, removedText, searchRows, templateList, type ItemList, type ItemRow } from "./itemList";
import { presetLists } from "./presets";
import "./my-items.css";

/** Rows drawn at first, and with each "Show more". */
const PAGE = 50;
/** Rows that can be dragged. Further down, a row is sent to the top instead. */
const DRAG_ROWS = 200;

type Tab = "all" | "mine" | "hidden";
type Undo = { text: string; run: () => void };
/** A list as drawn. `locked` rows (sponsored medicines) stay above the others. */
type Shown = ItemList & { locked?: ItemRow[] };
type ShownSection = { key: string; label: string; lists: Shown[]; count: number };

/** Everything the editor can suggest to this doctor, in its order: to arrange, hide or remove. */
export function MyItemsPage() {
  const tr = useT();
  const { session } = useAuth();
  const version = useItemsVersion();
  const { index, status } = useCatalog();
  const orgTick = useSyncExternalStore(subscribeOrgPublic, getOrgPublicVersion, () => 0);
  const unsent = useUnsent();
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState("med");
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim());
  const [undo, setUndo] = useState<Undo | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void itemsReady().then(() => live && setReady(true));
    void pullItems();
    return () => {
      live = false;
    };
  }, []);

  // Sections of other specialties are left out, unless the doctor uses them already.
  const doctorId = session?.doctor?.id ?? "";
  const specialty = editorSpecialty(session?.doctor?.specialty);
  const hiddenSections = useMemo(() => loadPrefs(doctorId, specialty).layout.hidden, [doctorId, specialty, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const offers = (key: SectionKey) => offersSection(key, specialty, hiddenSections);
  const [physio, diet] = [offers("physio"), offers("diet")];
  const presets = useMemo(() => presetLists(index, { physio, diet, dental: specialty === "dental" }), [index, physio, diet, specialty]);
  const templates = useAllTemplates(offers);

  const sections = useMemo((): ShownSection[] => {
    const all = templates.map((t) => ({ id: t.id, name: t.name, owner: t.owner, useCount: t.useCount, fills: [sectionLabel(t.section), summary(t.content)].filter(Boolean).join(" · ") }));
    const saved = (key: string) => getItem("term", key);
    const tpl = { key: "tpl", label: "Templates", lists: [templateList(all, arrangeTemplates(all, saved), saved)] };
    const rest = itemSections({ terms: listItems("term"), notes: listItems("note"), doses: listItems("dose"), presets })
      // A section the doctor does not use and has nothing in.
      .filter((s) => (s.key !== "diet" && s.key !== "custom" && s.key !== "form") || s.lists.length > 0);
    return [...rest.slice(0, -1), tpl, ...rest.slice(-1)].map((s) => ({ ...s, count: s.lists.reduce((n, l) => n + l.rows.length, 0) }));
  }, [version, presets, templates]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sponsored medicines are always first in the search, so here too; the doctor orders the others.
  const meds = useMemo(() => {
    const binds = getOrgPublicCached().pharmaBinds;
    const block = catalogBlocker();
    const bound = (r: ItemRow) => binds.some((b) => isBoundProduct(r.self!.data as { brand: string; generic: string }, b));
    const own = listItems("med").map(medRow).filter((r) => !isBlocked(r.self!.data as { brand: string }));
    const byKey = new Map(own.map((r) => [r.self!.key, r]));
    const locked = (index?.sponsoredMedicines(binds, block) ?? []).map((m) => byKey.get(m.id) ?? catalogueRow(m));
    const first = new Set(locked.map((r) => r.id));
    locked.push(...own.filter((r) => !first.has(r.id) && bound(r)));
    const taken = new Set([...locked, ...own].map((r) => r.self!.key));
    const others = (index?.rankedMedicines() ?? []).filter((m) => !taken.has(m.id) && !block?.blocks(m));
    const lockedIds = new Set(locked.map((r) => r.id));
    return { locked, lockedIds, own: own.filter((r) => !lockedIds.has(r.id)), others, byKey, find: (text: string) => index?.searchMedicines(text, 200, block, binds) ?? [] };
  }, [version, index, orgTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [open, tab, query]);

  const medCount = meds.locked.length + meds.own.length + meds.others.length;
  const medSection = useMemo((): ShownSection => {
    const wrap = (locked: ItemRow[], rows: ItemRow[], count: number): ShownSection => ({ key: "med", label: "Medicines", count, lists: [{ key: "med", locked, rows, hidden: [], movable: true }] });
    if (query) {
      const hits = meds.find(query).map((m) => meds.byKey.get(m.id) ?? catalogueRow(m));
      const rows = [...new Map([...searchRows(meds.own, query), ...hits].map((r) => [r.id, r])).values()];
      const locked = [...new Map([...searchRows(meds.locked, query), ...rows.filter((r) => meds.lockedIds.has(r.id))].map((r) => [r.id, r])).values()];
      const free = rows.filter((r) => !meds.lockedIds.has(r.id));
      return wrap(locked, free, locked.length + free.length);
    }
    return wrap(meds.locked, [...meds.own, ...meds.others.slice(0, Math.max(0, limit - meds.own.length)).map(catalogueRow)], medCount);
  }, [meds, query, limit, medCount]);

  const found = useMemo((): ShownSection[] => {
    if (!query) return [medSection, ...sections];
    return [
      medSection,
      ...sections.map((s) => {
        const lists = s.lists.map((l) => ({ ...l, rows: searchRows(l.rows, query), hidden: searchRows(l.hidden, query) }));
        return { ...s, lists, count: lists.reduce((n, l) => n + l.rows.length, 0) };
      }),
    ];
  }, [medSection, sections, query]);
  const shown = query ? found.filter((s) => s.count > 0) : found.filter((s) => s.key === open);
  const section = query ? undefined : shown[0];
  const hasHidden = !!section?.lists.some((l) => l.hidden.length);
  const view: Tab = query || (tab === "hidden" && !hasHidden) ? "all" : tab;

  const done = (text: string, run: () => void) => {
    setUndo({ text, run });
    // The pressed button is gone: keep the keyboard in the list.
    list.current?.focus();
  };
  const remove = (text: string, items: DoctorItem[]) => {
    deleteItems(items);
    done(text, () => restoreItems(items));
  };

  /** Every row the doctor's order counts from, whatever is searched or filtered now. */
  const fullRows = (key: string): ItemRow[] => (key === "med" ? [...meds.own, ...meds.others.slice(0, DRAG_ROWS).map(catalogueRow)] : sections.flatMap((s) => s.lists).find((l) => l.key === key)?.rows ?? []);
  const move = (key: string, row: ItemRow, to: number) => {
    const items = fullRows(key).flatMap((r) => r.self ?? []);
    const at = items.findIndex((it) => it.key === row.self?.key);
    if (!row.self || to === at) return;
    // A medicine found by searching may be far below the rows drawn.
    const all = at < 0 ? [...items, row.self] : items;
    place(all, at < 0 ? items.length : at, to);
  };
  /** Back to most used first. A preset that was only given a place is not remembered any more. */
  const resetOrder = (rows: ItemRow[]) => {
    const placed = rows.flatMap((r) => (r.self && placeOf(r.self) !== null ? [r.self] : []));
    settle(placed, "pos");
    done("Order set back to most used first.", () => restoreItems(placed));
  };
  const hide = (row: ItemRow) => {
    const it = row.self!;
    const saved = !!getItem(it.kind, it.key);
    const { pos: _pos, ...data } = it.data;
    putData([{ it, data: { ...data, hidden: true } }]);
    done(`“${row.label}” hidden. It is hidden only for you.`, () => (saved ? restoreItems([it]) : deleteItems([it])));
  };
  const unhide = (row: ItemRow) => {
    settle([row.self!], "hidden");
    done(`“${row.label}” is suggested again.`, () => restoreItems([row.self!]));
  };

  const drawRow = (l: Shown, r: ItemRow, n: number, canDrag: boolean) => {
    const pos = l.movable && r.self ? placeOf(r.self) : null;
    return (
      <Row
        key={r.id}
        row={r}
        drag={canDrag}
        grid={l.movable}
        place={pos}
        mark={l.key === "med" ? undefined : r.self && l.movable ? (r.preset ? "Ready-made" : "Mine") : undefined}
        onTop={l.movable && r.self && !(n === 0 && view === "all" && !query) ? () => move(l.key, r, 0) : undefined}
        openNotes={!!query}
        onMoveNote={query ? undefined : (from, to) => place(r.notes.map((x) => x.item), from, to)}
        onRemoveNote={(x) => remove(`Note “${x.label}” removed.`, [x.item])}
        action={
          l.key === "tpl" || (r.preset && l.key !== "med") ? (
            <button type="button" className="mi-link" aria-label={`Hide ${r.label}`} title="Do not suggest this to me" onClick={() => hide(r)}>
              Hide
            </button>
          ) : r.items.length > 0 ? (
            // A search may show only some of a row's notes; removing the row removes all it holds.
            <RemoveButton label={r.label} onClick={() => remove(removedText(r), r.items)} />
          ) : null
        }
      />
    );
  };

  const drawList = (s: ShownSection, l: Shown) => {
    const locked = view === "hidden" ? [] : l.locked ?? [];
    const mine = (r: ItemRow) => (l.key === "med" ? r.items.length > 0 : !r.preset);
    const rows = view === "hidden" ? l.hidden : view === "mine" ? l.rows.filter(mine) : l.rows;
    if (!rows.length && !locked.length) return null;
    const total = s.key === "med" && !query && view === "all" ? medCount - locked.length : rows.length;
    const cut = rows.slice(0, limit);
    const dragging = l.movable && view === "all" && !query;
    const drag = dragging ? cut.slice(0, DRAG_ROWS) : [];
    const placed = l.movable && rows.some((r) => r.self && placeOf(r.self) !== null);
    return (
      <div key={l.key} className="mi-group">
        {(l.label || (placed && dragging)) && (
          <div className="mi-group-head">
            {l.label && <h3>{l.label}</h3>}
            {placed && dragging && (
              <button type="button" className="mi-link" onClick={() => resetOrder(fullRows(l.key))}>
                Go back to most used first
              </button>
            )}
          </div>
        )}
        {locked.length > 0 && (
          <ul>
            {locked.map((r) => (
              <li key={r.id} className="mi-row is-movable">
                <span className="mi-lock" role="img" aria-label="Sponsored: always first" title="Sponsored: always first">
                  <LockIcon />
                </span>
                <Label row={r} tag="Sponsored" />
                <Uses row={r} />
              </li>
            ))}
          </ul>
        )}
        {view === "hidden" ? (
          <ul>
            {cut.map((r) => (
              <li key={r.id} className="mi-row">
                <Label row={r} />
                <Uses row={r} />
                <button type="button" className="mi-link" aria-label={`Show ${r.label} again`} onClick={() => unhide(r)}>
                  Show
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <SortableList ids={drag.map((r) => r.id)} onMove={(from, to) => move(l.key, drag[from], to)}>
            <ul>
              {drag.map((r, n) => drawRow(l, r, n, true))}
              {cut.slice(drag.length).map((r, n) => drawRow(l, r, drag.length + n, false))}
            </ul>
          </SortableList>
        )}
        {total > cut.length && <MoreRows left={total - cut.length} onMore={() => setLimit((n) => n + PAGE)} />}
      </div>
    );
  };

  const loading = !ready || (!index && status.state === "loading");
  return (
    <div className="mi">
      <header className="mi-head">
        <div>
          <h1>{tr("myItems")}</h1>
          <p>What the Rx editor suggests to you, in this order. Drag a row to change its place. Changes here are only for you, and your saved prescriptions stay as they are.</p>
        </div>
        <input className="mi-search" type="search" value={q} placeholder="Search all items" aria-label="Search all items" onChange={(e) => setQ(e.target.value)} />
      </header>
      {unsent > 0 && (
        <p className="mi-unsent" role="status">
          {unsent} change{unsent === 1 ? " is" : "s are"} saved only on this computer until it is online again. Do not clear its data before that.
        </p>
      )}

      <div className="mi-body">
        <nav className="mi-nav" aria-label="Sections">
          {found.map((s) => (
            <button
              key={s.key}
              type="button"
              className={!query && s.key === open ? "is-on" : ""}
              aria-current={!query && s.key === open ? "true" : undefined}
              onClick={() => {
                setOpen(s.key);
                setTab("all");
                setQ("");
              }}
            >
              <span>{s.label}</span>
              <span className="mi-count">{s.count.toLocaleString("en-US")}</span>
            </button>
          ))}
        </nav>

        <div className="mi-list" ref={list} tabIndex={-1}>
          {shown.map((s) => {
            const lists = s.lists.map((l) => drawList(s, l)).filter(Boolean);
            return (
              <section key={s.key} aria-label={s.label}>
                <div className="mi-title">
                  <h2>{s.label}</h2>
                  {!query && !["dose", "form"].includes(s.key) && (
                    <div className="mi-tabs" role="group" aria-label="Show">
                      {(["all", "mine", ...(hasHidden ? ["hidden" as const] : [])] as Tab[]).map((t) => (
                        <button key={t} type="button" aria-pressed={view === t} className={view === t ? "is-on" : ""} onClick={() => setTab(t)}>
                          {t === "all" ? "All" : t === "mine" ? "Mine" : "Hidden"}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {lists.length > 0 ? lists : <p className="mi-empty">{loading ? "Loading…" : view === "mine" ? "Nothing of your own here yet." : "Nothing remembered here yet. Items appear after you save a prescription with them."}</p>}
              </section>
            );
          })}
          {query && shown.length === 0 && <p className="mi-empty">Nothing found for “{query}”.</p>}
        </div>
      </div>

      <div className="mi-undo" role="status">
        {undo && (
          <div>
            <span>{undo.text}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                undo.run();
                setUndo(null);
                list.current?.focus();
              }}
            >
              Undo
            </button>
            <button type="button" className="mi-x" aria-label="Close" onClick={() => setUndo(null)}>
              ✕
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Gives the moved item, and those it passed, their place. */
const place = (list: DoctorItem[], from: number, to: number) => putData(movePlaces(list, from, to).map(({ it, pos }) => ({ it, data: { ...it.data, pos } })));

/** Takes the place or the hiding off. An item that held nothing else goes: it was never used. */
function settle(list: DoctorItem[], field: "pos" | "hidden") {
  const bare = (it: DoctorItem) => {
    const { [field]: _gone, ...data } = it.data;
    return data;
  };
  const kept = (it: DoctorItem) => it.useCount > 0 || !!it.pinned || !!it.adminAdjust;
  deleteItems(list.filter((it) => !kept(it)));
  putData(list.filter(kept).map((it) => ({ it, data: bare(it) })));
}

/** Changes that have not reached the server, while it cannot be reached. */
function useUnsent(): number {
  const [n, setN] = useState(0);
  useEffect(() => subscribeSync(() => setN(syncOnline() ? 0 : getStatus().pendingOps)), []);
  return n;
}

function Row({
  row: r,
  drag,
  grid,
  place: at,
  mark,
  onTop,
  openNotes,
  onMoveNote,
  onRemoveNote,
  action,
}: {
  row: ItemRow;
  drag: boolean;
  /** The row has the place columns. */
  grid: boolean;
  place: number | null;
  mark?: string;
  onTop?: () => void;
  openNotes: boolean;
  onMoveNote?: (from: number, to: number) => void;
  onRemoveNote: (n: ItemRow["notes"][number]) => void;
  action: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const notes = open || openNotes;
  const body = (
    <>
      <div className={`mi-row${grid ? " is-movable" : ""}`}>
        {grid && (
          <span className="mi-place">
            <span className="mi-grip">{drag && <RowGrip />}</span>
            {onTop && (
              <button type="button" className="mi-move" aria-label={`Move ${r.label} to the top`} title="Move to the top" onClick={onTop}>
                <TopIcon />
              </button>
            )}
            <span className="mi-pos">{at !== null && at + 1}</span>
          </span>
        )}
        <Label row={r} tag={mark}>
          {r.notes.length > 0 && !openNotes && (
            <button type="button" className="mi-link mi-notes" aria-expanded={open} onClick={() => setOpen(!open)}>
              Notes ({r.notes.length})
            </button>
          )}
        </Label>
        <Uses row={r} />
        <span className="mi-action">{action}</span>
      </div>
      {notes && r.notes.length > 0 && (
        <SortableList ids={r.notes.map((n) => n.id)} disabled={!onMoveNote} onMove={(from, to) => onMoveNote?.(from, to)}>
          <ul>
            {r.notes.map((n) => (
              <SortableRow key={n.id} id={n.id} name={n.label} className="mi-row is-note">
                <span className="mi-grip">
                  <RowGrip />
                </span>
                <span className="mi-label">{n.label}</span>
                <span className="mi-uses">{usesText(n.item.useCount)}</span>
                <RemoveButton label={n.label} onClick={() => onRemoveNote(n)} />
              </SortableRow>
            ))}
          </ul>
        </SortableList>
      )}
    </>
  );
  return drag ? (
    <SortableRow id={r.id} name={r.label}>
      {body}
    </SortableRow>
  ) : (
    <li>{body}</li>
  );
}

const usesText = (n?: number) => (n ? `${n} use${n === 1 ? "" : "s"}` : "");

const Label = ({ row, tag, children }: { row: ItemRow; tag?: string; children?: ReactNode }) => (
  <span className="mi-label">
    {row.label}
    {row.sub && <small>{row.sub}</small>}
    {tag && <small className="mi-tag">{tag}</small>}
    {children}
  </span>
);

const Uses = ({ row }: { row: ItemRow }) => (
  <>
    <span className="mi-uses">{usesText(row.uses)}</span>
    <span className="mi-date">{row.at && shortDate(row.at)}</span>
  </>
);

/** More rows when it is scrolled to, or pressed. */
function MoreRows({ left, onMore }: { left: number; onMore: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const more = useRef(onMore);
  more.current = onMore;
  useEffect(() => {
    const seen = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && more.current(), { rootMargin: "300px" });
    seen.observe(ref.current!);
    return () => seen.disconnect();
  }, [left]);
  return (
    <button ref={ref} type="button" className="mi-more" onClick={onMore}>
      Show more ({left.toLocaleString("en-US")})
    </button>
  );
}

const TopIcon = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 2.5h10M8 13.5V6M4.5 9 8 5.5 11.5 9" />
  </svg>
);

const LockIcon = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    <rect x="3" y="7" width="10" height="7" rx="1.5" />
    <path d="M5 7V5a3 3 0 0 1 6 0v2" />
  </svg>
);

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="mi-x" aria-label={`Remove ${label}`} title="Remove" onClick={onClick}>
      ✕
    </button>
  );
}
