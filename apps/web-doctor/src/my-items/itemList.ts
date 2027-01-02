/**
 * The My items page as data (pure): what the editor remembers and the
 * ready-made presets, in the order the editor suggests them.
 */

import { isHiddenByDoctor, labelKey, type DoctorItem } from "../doctorData/itemRules.ts";
import { TEMPLATE_SECTION, templateKey } from "../groups/arrange.ts";
import { HX_SUBTYPES } from "../editor/sections/history/meta.ts";
import { RX_DURATIONS, RX_TIMING } from "../editor/sections/medicine/meta.ts";
import { SPECIALTY_FORMS } from "../editor/sections/specialties/forms/index.ts";
import { DURATION_UNIT_OPTIONS } from "../editor/sections/shared/fields.ts";

export type ItemRow = {
  id: string;
  label: string;
  /** Small grey text: generic name, history type, the usual dose. */
  sub?: string;
  /** Absent for a term that is only here to hold its notes, and for doses (not counted). */
  uses?: number;
  /** Last used, or for a dose when it was saved. */
  at?: string | null;
  /** What removing the row removes: the item and its notes. */
  items: DoctorItem[];
  notes: { id: string; label: string; item: DoctorItem }[];
  /** What gets the doctor's place, or is hidden: the remembered item, or a new one for a preset never used. */
  self?: DoctorItem;
  /** On the ready-made lists: it can be hidden, not removed. */
  preset?: boolean;
};

/** Rows that are ordered together: one suggestion box of the editor. */
export type ItemList = { key: string; /** When a section has several. */ label?: string; rows: ItemRow[]; /** Presets this doctor hid. */ hidden: ItemRow[]; /** The doctor can order the rows. */ movable: boolean };

export type ItemSection = { key: string; label: string; lists: ItemList[] };

export type PresetItem = { label: string; labelBn?: string; hint?: string };

/** Key prefixes ("hx.medical", "plan.physio") join their section. */
const TERM_SECTIONS = [
  { key: "rxnote", label: "Medicine remarks" },
  { key: "cc", label: "Complaints" },
  { key: "hx", label: "History" },
  { key: "oe", label: "Examination" },
  { key: "inv", label: "Investigations" },
  { key: "dx", label: "Diagnosis" },
  { key: "adv", label: "Advice" },
  { key: "plan", label: "Plan" },
  { key: "diet", label: "Diet chart" },
  { key: "vax", label: "Vaccination" },
  { key: "fu", label: "Follow-up" },
  // "custom.<title>" and "form.<form>.<field>" (doctorData/learn.ts).
  { key: "custom", label: "Custom sections" },
  { key: "form", label: "Specialty forms" },
];

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const rowId = (it: DoctorItem) => `${it.kind}|${it.key}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function subTypeLabel(prefix: string): string | undefined {
  if (prefix === "plan.physio") return "Physiotherapy";
  if (prefix.startsWith("custom.")) return capital(prefix.slice(7));
  if (prefix.startsWith("form.")) return SPECIALTY_FORMS.find((f) => f.id === prefix.split(".")[1])?.title;
  return prefix.startsWith("hx.") ? HX_SUBTYPES.find((t) => t.key === prefix.slice(3))?.label : undefined;
}

function durationText(d: string): string {
  const preset = RX_DURATIONS.find((o) => o.value === d)?.label;
  if (preset) return preset;
  const m = /^(\d+)([dwmy])$/.exec(d);
  const unit = m && DURATION_UNIT_OPTIONS.find((o) => o.value === m[2])?.label;
  return unit ? `${m![1]} ${m![1] === "1" ? unit.slice(0, -1) : unit}` : d;
}

/** "1+0+1 · After food · 7 days" */
function doseText(d: Record<string, unknown>): string {
  const timing = text(d.timing).split(",").map((t) => RX_TIMING.find((o) => o.value === t.trim())?.label ?? t.trim()).filter(Boolean).join(", ");
  return [text(d.dose), timing, durationText(text(d.duration))].filter(Boolean).join(" · ");
}

function doseRow(it: DoctorItem): ItemRow {
  const recent = Array.isArray(it.data.recent) ? (it.data.recent as Record<string, unknown>[]) : [];
  const dose = text(it.data.dose) ? doseText(it.data) : `No default. Recent: ${recent.map((r) => text(r?.dose)).filter(Boolean).join(", ")}`;
  return {
    id: rowId(it),
    label: capital(it.key.slice(2)),
    // "g:" doses are offered for every brand of the generic.
    sub: it.key.startsWith("g:") ? `${dose} (any brand)` : dose,
    at: it.updatedAt,
    items: [it],
    notes: [],
  };
}

export function medRow(it: DoctorItem): ItemRow {
  const d = it.data;
  return {
    id: rowId(it),
    label: [text(d.brand), text(d.strength)].filter(Boolean).join(" "),
    sub: [text(d.generic), text(d.form)].filter(Boolean).join(" · ") || undefined,
    uses: it.useCount || undefined,
    at: it.lastUsedAt,
    items: [it],
    notes: [],
    self: it,
  };
}

/** A medicine of the catalogue the doctor has not used: the item it becomes when they give it a place. */
export function catalogueRow(m: { id: string; brand: string; generic: string; strength: string; form: string }): ItemRow {
  const { id, brand, generic, strength, form } = m;
  const self: DoctorItem = { kind: "med", key: id, data: { id, brand, generic, strength, form }, useCount: 0, lastUsedAt: null, updatedAt: "" };
  return { ...medRow(self), uses: undefined, items: [], self, preset: true };
}

const empty = (kind: DoctorItem["kind"], key: string, data: DoctorItem["data"]): DoctorItem => ({ kind, key, data, useCount: 0, lastUsedAt: null, updatedAt: "" });

/** One list: the doctor's own terms in their order, then the presets they have not used, each with its notes. */
function termList(prefix: string, own: DoctorItem[], notes: DoctorItem[], presets: PresetItem[]): ItemList {
  /** A form field is not a suggestion itself, only what was typed in it. */
  const form = prefix.startsWith("form.");
  const rows: ItemRow[] = [];
  const hidden: ItemRow[] = [];
  // As in a note's key, so each note finds its item.
  const byItem = new Map<string, ItemRow>();
  const ready = new Set(presets.map((p) => labelKey(p.label)));
  const seen = new Set<string>();
  const add = (label: string, row: ItemRow, to = rows) => {
    to.push(row);
    byItem.set(labelKey(label).slice(0, 120), row);
  };
  for (const it of own) {
    const label = text(it.data.label);
    const k = labelKey(label);
    seen.add(k);
    const used = it.useCount > 0;
    add(label, { id: rowId(it), label, sub: text(it.data.labelBn) || undefined, uses: used ? it.useCount : undefined, at: it.lastUsedAt, items: [it], notes: [], self: it, preset: ready.has(k) }, isHiddenByDoctor(it) ? hidden : rows);
  }
  for (const p of presets) {
    const k = labelKey(p.label);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const { label, labelBn, hint } = p;
    const self = empty("term", `${prefix}|${k}`, { label, ...(labelBn ? { labelBn } : {}), ...(hint ? { hint } : {}) });
    add(label, { id: rowId(self), label, sub: labelBn || undefined, items: [], notes: [], self, preset: true });
  }
  for (const it of notes) {
    const itemKey = it.key.slice(prefix.length + 1, it.key.lastIndexOf("|"));
    let row = byItem.get(itemKey);
    if (!row) {
      // The item itself is not remembered: its notes still need a place.
      const label = text(it.data.item) || itemKey;
      row = { id: `notes|${prefix}|${itemKey}`, label, items: [], notes: [], self: form ? undefined : empty("term", `${prefix}|${labelKey(label)}`, { label }) };
      add(label, row);
    }
    row.items.push(it);
    row.notes.push({ id: rowId(it), label: text(it.data.label), item: it });
  }
  return { key: prefix, label: subTypeLabel(prefix), rows, hidden, movable: !form };
}

function byPrefix(list: DoctorItem[]): Map<string, DoctorItem[]> {
  const out = new Map<string, DoctorItem[]>();
  for (const it of list) {
    const prefix = it.key.slice(0, it.key.indexOf("|"));
    (out.get(prefix) ?? out.set(prefix, []).get(prefix)!).push(it);
  }
  return out;
}

/** Templates with the doctor's own order and the ones they hid. `list` is already in that order, hidden ones left out. */
export function templateList(all: { id: string; name: string; owner: "mine" | "preset"; useCount?: number; fills: string }[], shown: { id: string }[], saved: (key: string) => DoctorItem | undefined): ItemList {
  const rows = new Map(
    all.map((t) => {
      const key = templateKey(t.id);
      const self = saved(key) ?? empty("term", key, { label: t.name });
      return [t.id, { id: rowId(self), label: t.name, sub: t.fills, uses: t.useCount || undefined, items: [], notes: [], self, preset: t.owner === "preset" } satisfies ItemRow as ItemRow];
    }),
  );
  const out = shown.flatMap((t) => rows.get(t.id) ?? []);
  const listed = new Set(out);
  return { key: TEMPLATE_SECTION, rows: out, hidden: [...rows.values()].filter((r) => !listed.has(r)), movable: true };
}

/**
 * Every section but medicines and templates, empty ones too. Each list must
 * come best first (listItems); that order is kept. `presets` are by list, in
 * the order the editor offers them.
 */
export function itemSections({ terms, notes, doses, presets = new Map() }: { terms: DoctorItem[]; notes: DoctorItem[]; doses: DoctorItem[]; presets?: ReadonlyMap<string, PresetItem[]> }): ItemSection[] {
  const own = byPrefix(terms);
  const noted = byPrefix(notes);
  own.delete(TEMPLATE_SECTION);
  const bySection = new Map<string, ItemList[]>(TERM_SECTIONS.map((s) => [s.key, []]));
  for (const prefix of new Set([...presets.keys(), ...own.keys(), ...noted.keys()])) {
    const key = prefix.split(".")[0];
    const list = termList(prefix, own.get(prefix) ?? [], noted.get(prefix) ?? [], presets.get(prefix) ?? []);
    if (!bySection.has(key)) bySection.set(key, []);
    bySection.get(key)!.push(list);
  }
  const known = new Set(TERM_SECTIONS.map((s) => s.key));
  const dose = [...doses].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(doseRow);
  return [
    ...TERM_SECTIONS.map((s) => ({ ...s, lists: bySection.get(s.key)! })),
    // Remembered by a newer version of the app.
    ...[...bySection].filter(([key]) => !known.has(key)).map(([key, lists]) => ({ key, label: capital(key), lists })),
    { key: "dose", label: "Usual doses", lists: [{ key: "dose", rows: dose, hidden: [], movable: false }] },
  ];
}

/** Rows with every word typed. A row found by one of its notes shows only the notes that match. */
export function searchRows(rows: ItemRow[], query: string): ItemRow[] {
  const words = labelKey(query).split(" ").filter(Boolean);
  if (!words.length) return rows;
  const has = (s: string) => {
    const k = labelKey(s);
    return words.every((w) => k.includes(w));
  };
  return rows.flatMap((r) => {
    if (has(`${r.label} ${r.sub ?? ""}`)) return [r];
    const notes = r.notes.filter((n) => has(`${r.label} ${n.label}`));
    return notes.length ? [{ ...r, notes }] : [];
  });
}

/** What the Undo bar says: “Pain” and 2 notes removed. */
export function removedText(row: ItemRow): string {
  const n = row.items.filter((it) => it.kind === "note").length;
  const notes = `${n} note${n === 1 ? "" : "s"}`;
  if (n && n === row.items.length) return `${notes} for “${row.label}” removed.`;
  return `“${row.label}”${n ? ` and ${notes}` : ""} removed.`;
}
