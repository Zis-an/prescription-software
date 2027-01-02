import { makeAutoObservable, toJS } from "mobx";
import { applyGroup, removeGroup, type GroupContent, type GroupSection } from "../../groups/apply";
import { INTERACTION_SHEET } from "../safety/interactionOverrides";
import { formatSection } from "../format";
import { emptyContent, upgradeContent, type CustomItem, type FuContent, type OeFinding, type RxContentV2 } from "../content";
import { CORE_SECTIONS, getModule, getSection, type SectionKey, type VitalKey } from "../sections";
import { VITALS_LINE_INDEX } from "../sections/onExamination/model";
import { moved } from "../sections/shared/reorder";
import { blockAt, figures, formAtLine } from "../sections/specialties/forms";

/** Sections whose items are a plain list in content (O/E edits its findings). */
export type ListKey = Exclude<SectionKey, "fu" | "glass">;

/** The item type of a section list. */
export type ItemOf<K extends ListKey> = K extends "oe" ? OeFinding : RxContentV2[K] extends (infer T)[] ? T : never;

/**
 * The prescription being edited. Holds data in the `RxContentV2` shape, so
 * saving needs no mapping (STATE_MANAGEMENT.md §4). Section editors call the
 * actions below; search-and-add actions arrive with E-03 onward.
 */
/** The last group or template applied, so it can be undone while nothing else changed. */
export type LastApply = { name: string; added: number; before: RxContentV2; after: string };

export class RxDocument {
  content: RxContentV2;
  lastApply: LastApply | null = null;

  constructor(initial?: RxContentV2) {
    this.content = initial ? upgradeContent(structuredClone(toJS(initial))) : emptyContent();
    makeAutoObservable(this, {}, { autoBind: true });
  }

  /** Item count for a section header. Reads only that section. */
  count(key: SectionKey): number {
    return getModule(key).count(this.content);
  }

  get total(): number {
    return CORE_SECTIONS.reduce((n, m) => n + m.count(this.content), 0);
  }

  // --- list items ------------------------------------------------------------

  private list(key: ListKey): unknown[] {
    return key === "oe" ? this.content.oe.findings : this.content[key];
  }

  /** The index of the same item in a section list (by label; brand and strength in Rx), or -1. */
  indexOf<K extends ListKey>(key: K, item: ItemOf<K>): number {
    const l = this.list(key) as Array<{ label?: string; brand?: string; strength?: string }>;
    const it = item as { label?: string; brand?: string; strength?: string };
    const same = (a: string | undefined, b: string | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
    return key === "rx"
      ? l.findIndex((x) => same(x.brand, it.brand) && same(x.strength, it.strength))
      : key === "hx"
        ? l.findIndex((x) => same(x.label, it.label) && (x as { subType?: string }).subType === (item as { subType?: string }).subType)
        : key === "diet"
          ? l.findIndex((x) => same(x.label, it.label) && (x as { meal?: string }).meal === (item as { meal?: string }).meal)
          : key === "vax"
            ? l.findIndex((x) => same(x.label, it.label) && (x as { dose?: number }).dose === (item as { dose?: number }).dose)
            : l.findIndex((x) => same(x.label, it.label));
  }

  findItem<K extends ListKey>(key: K, item: ItemOf<K>): ItemOf<K> | undefined {
    return this.list(key)[this.indexOf(key, item)] as ItemOf<K> | undefined;
  }

  /**
   * Adds an item to a section list and returns its index. A label already in
   * the list is not added twice; its index is returned instead.
   */
  addItem<K extends ListKey>(key: K, item: ItemOf<K>): number {
    const dup = this.indexOf(key, item);
    if (dup >= 0) return dup;
    return this.list(key).push(item) - 1;
  }

  removeItem(key: ListKey, index: number) {
    const l = this.list(key);
    if (index >= 0 && index < l.length) l.splice(index, 1);
  }

  /**
   * Removes one pad line of a section: a list item, the O/E vitals line
   * (clears the vitals), the follow-up line (clears the follow-up) or a line
   * of a specialty form (clears that part of the form).
   */
  removePadLine(key: SectionKey, index: number) {
    const form = formAtLine(key, index);
    if (form) blockAt(form, index)?.fields.forEach((f) => this.setSpecialtyField(form.id, f.id, ""));
    else if (key === "fu") this.content.fu = null;
    else if (key === "oe" && index === VITALS_LINE_INDEX) this.content.oe.vitals = {};
    else if (key !== "glass") this.removeItem(key, index);
  }

  /** Empties one pad section: its items, vitals, form lines and pictures. Undo puts them back. */
  clearSection(key: SectionKey) {
    const before = toJS(this.content);
    const n = this.count(key);
    const lines = formatSection(key, this.content).flatMap((g) => g.lines.map((l) => l.index));
    const pictures = key === "oe" ? figures(this.content).flatMap((f) => f.index ?? []) : [];
    for (const i of [...lines, ...pictures]) if (formAtLine(key, i)) this.removePadLine(key, i);
    if (key === "fu") this.content.fu = null;
    else if (key === "oe") this.content.oe = { vitals: {}, findings: [] };
    else if (key !== "glass") this.list(key).splice(0);
    this.cleared(getSection(key).title, n, before);
  }

  /** Empties one of the doctor's own list sections. */
  clearCustomSection(sectionId: string, title: string) {
    const before = toJS(this.content);
    const n = this.content.custom?.[sectionId]?.length ?? 0;
    if (n) delete this.content.custom![sectionId];
    this.cleared(title, n, before);
  }

  private cleared(name: string, count: number, before: RxContentV2) {
    if (count) this.lastApply = { name, added: -count, before: structuredClone(before), after: JSON.stringify(this.content) };
  }

  /**
   * Moves an item from one place to another in the list on screen. `slots` are
   * that list's indexes in the section: neighbours in a sub-list (History →
   * Family) may be apart there, and what is between them stays.
   */
  reorder(key: ListKey, slots: number[], from: number, to: number) {
    const l = this.list(key);
    if (slots.some((i) => i < 0 || i >= l.length)) return;
    const items = moved(slots.map((i) => l[i]), from, to);
    slots.forEach((slot, n) => (l[slot] = items[n]));
  }

  updateItem<K extends ListKey>(key: K, index: number, patch: Partial<ItemOf<K>>) {
    const item = this.list(key)[index];
    if (item && typeof item === "object") Object.assign(item, patch);
  }

  // --- section-specific -------------------------------------------------------

  setVital(key: VitalKey, value: string) {
    const v = value.trim();
    if (v) this.content.oe.vitals[key] = v;
    else delete this.content.oe.vitals[key];
  }

  setFollowUp(patch: Partial<FuContent>) {
    const fu = { ...(this.content.fu ?? { texts: [] }), ...patch };
    for (const k of ["date", "days"] as const) if (fu[k] === undefined) delete fu[k];
    if (!fu.tests?.length) delete fu.tests;
    this.content.fu = fu.date || fu.days || fu.texts.length || fu.tests ? fu : null;
  }

  addCustomItem(sectionId: string, label: string, note?: string) {
    const text = label.trim();
    if (!text) return;
    // Assign first, then read back: MobX stores an observable copy of what is assigned.
    if (!this.content.custom) this.content.custom = {};
    if (!this.content.custom[sectionId]) this.content.custom[sectionId] = [];
    const n = note?.trim();
    this.content.custom[sectionId].push(n ? { label: text, note: n } : { label: text });
  }

  updateCustomItem(sectionId: string, index: number, patch: Partial<CustomItem>) {
    const item = this.content.custom?.[sectionId]?.[index];
    if (item) Object.assign(item, patch);
  }

  reorderCustom(sectionId: string, from: number, to: number) {
    const l = this.content.custom?.[sectionId];
    if (l) l.splice(0, l.length, ...moved(l, from, to));
  }

  removeCustomItem(sectionId: string, index: number) {
    this.content.custom?.[sectionId]?.splice(index, 1);
  }

  setSpecialtyField(specialtyId: string, fieldId: string, value: string) {
    if (!this.content.specialty) this.content.specialty = {};
    if (!this.content.specialty[specialtyId]) this.content.specialty[specialtyId] = {};
    const sheet = this.content.specialty[specialtyId];
    if (value) sheet[fieldId] = value;
    else delete sheet[fieldId];
    // An emptied sheet goes away, so the prescription does not count as written.
    if (!Object.keys(sheet).length) delete this.content.specialty[specialtyId];
    if (specialtyId === INTERACTION_SHEET && !Object.keys(this.content.specialty).length) delete this.content.specialty;
  }

  /** Specialty sheets that hold writing: reasons for drug interactions are none by themselves. */
  private get hasSheets(): boolean {
    return Object.entries(this.content.specialty ?? {}).some(([id, s]) => id !== INTERACTION_SHEET && Object.keys(s).length);
  }

  replace(content: RxContentV2) {
    this.content = upgradeContent(structuredClone(toJS(content)));
    this.lastApply = null;
  }

  /** Starts a blank prescription. */
  clear() {
    this.content = emptyContent();
    this.lastApply = null;
  }

  // --- groups and templates ---------------------------------------------------

  /**
   * Applies a group or template (see groups/apply.ts): adds what is not there
   * yet, or first empties `replace`. Returns how many items it added.
   */
  applyGroup(name: string, add: GroupContent, opts: { replace?: GroupSection; groupId?: string } = {}): number {
    const before = toJS(this.content);
    const r = applyGroup(before, add, opts);
    if (r.added === 0 && !opts.replace) return 0;
    this.content = r.content;
    this.lastApply = { name, added: r.added, before: structuredClone(before), after: JSON.stringify(r.content) };
    return r.added;
  }

  /**
   * Takes a group's or template's items back out (Remove on a group, × on an
   * applied template). Undo puts them back while nothing else changed.
   */
  removeGroup(name: string, add: GroupContent, groupId?: string): number {
    const before = toJS(this.content);
    const r = removeGroup(before, add, groupId);
    if (r.removed === 0 && !(groupId && before.groupsApplied.includes(groupId))) return 0;
    this.content = r.content;
    this.lastApply = { name, added: -r.removed, before: structuredClone(before), after: JSON.stringify(r.content) };
    return r.removed;
  }

  /** True while the last apply can still be undone: nothing was changed after it. */
  get canUndoApply(): boolean {
    return !!this.lastApply && this.lastApply.after === JSON.stringify(this.content);
  }

  undoApply() {
    if (!this.canUndoApply || !this.lastApply) return;
    this.content = this.lastApply.before;
    this.lastApply = null;
  }

  /** True when nothing has been written in any section. */
  get isEmpty(): boolean {
    const c = this.content;
    const custom = Object.values(c.custom ?? {}).some((l) => l.length);
    const specialty = this.hasSheets;
    return this.total === 0 && !custom && !specialty;
  }

  /**
   * True when the doctor has written something beyond the vitals the visit
   * starts with: what is worth keeping as a draft.
   */
  get hasWriting(): boolean {
    if (this.isEmpty) return false;
    const c = this.content;
    const vitalsOnly = this.total === 1 && c.oe.findings.length === 0 && Object.values(c.oe.vitals).some(Boolean);
    if (!vitalsOnly) return true;
    return Object.values(c.custom ?? {}).some((l) => l.length) || this.hasSheets;
  }

  /** Plain snapshot for save, autosave and print. */
  toContent(): RxContentV2 {
    return toJS(this.content);
  }
}
