import { useMemo } from "react";
import { allowedContent, leftOutText } from "../../../catalog/blocklist";
import { useCatalog } from "../../../catalog/catalog";
import type { CatalogGroupSection, CatalogIndex } from "../../../catalog/search";
import { contentFromLabels, contentFromTemplate, countItems, groupStatus, type GroupContent, type GroupSection } from "../../../groups/apply";
import { getItem, useItemsVersion } from "../../../doctorData/items";
import { arrangeTemplates } from "../../../groups/arrange";
import { markGroupUsed, useDoctorGroups, type DoctorGroup } from "../../../groups/store";
import { useToast } from "../../../lib/toast";
import { sameTemplate } from "../../../onboarding/model";
import { DIET_SAMPLES } from "../../sections/dietChart/foods";
import { confirmSameGenericAdds } from "../../sections/medicine/confirmSameGeneric";
import { PHYSIO_SAMPLES } from "../../sections/physiotherapy/suggestions";
import { CORE_SECTIONS, getModule, offersSection, type SectionKey } from "../../sections";
import { useEditor } from "../../store/context";
import type { GroupView } from "./GroupCard";

/** Editor sections that have platform preset groups in the catalogue. */
const PRESET_SECTION: Partial<Record<SectionKey, CatalogGroupSection>> = {
  cc: "cc",
  hx: "hx",
  oe: "oe",
  inv: "inv",
  dx: "dx",
  physio: "physio",
  diet: "diet",
  plan: "plan",
  adv: "adv",
  fu: "fu",
  rx: "rx",
};

export const ownView = (g: DoctorGroup): GroupView => ({
  id: g.id,
  section: g.section,
  name: g.name,
  owner: "mine",
  content: g.content,
  useCount: g.useCount,
});

/** Built in: their lines carry a meal, a dose or a frequency, which a platform group has no place for. */
const SAMPLES: Partial<Record<SectionKey, GroupView[]>> = {
  physio: PHYSIO_SAMPLES.map((g) => ({ id: g.id, section: "physio", name: g.name, owner: "preset", content: { physio: g.items } })),
  diet: DIET_SAMPLES.map((g) => ({ id: g.id, section: "diet", name: g.name, owner: "preset", content: { diet: g.items } })),
};

/** The platform's preset groups for a section, in the doctor's specialty. */
export function presetViews(index: CatalogIndex | null, section: SectionKey): GroupView[] {
  const cat = PRESET_SECTION[section];
  const samples = SAMPLES[section] ?? [];
  if (!cat || !index) return samples;
  return [...samples, ...index
    .groupsFor(cat, 200)
    .map((g): GroupView => ({ id: g.id, section, name: g.name, owner: "preset", content: contentFromLabels(section, g.items), specialty: g.specialty || undefined, general: g.tier < 2 }))
    .filter((g) => countItems(g.content) > 0)];
}

/** What a template fills: "All sections", or the section's name. */
export const sectionLabel = (s: GroupSection) => (s === "all" ? "All sections" : getModule(s).def.title);

/** The order and the hidden ones the doctor chose in My items. Re-renders when they change. */
export function useArranged<T extends { id: string }>(list: T[]): T[] {
  const version = useItemsVersion();
  return useMemo(() => arrangeTemplates(list, (key) => getItem("term", key)), [list, version]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Every template: whole prescriptions and the groups of every section. The
 * doctor's own come first (most used first), then the platform presets.
 * `offers` leaves out the presets of sections the doctor does not use.
 */
export function useAllTemplates(offers: (key: SectionKey) => boolean): GroupView[] {
  const { list } = useDoctorGroups();
  const { index } = useCatalog();
  const own = useMemo(() => list.map(ownView), [list]);
  const offered = CORE_SECTIONS.map((m) => m.def.key).filter(offers).join(",");
  const presets = useMemo(() => {
    const sections = offered.split(",").flatMap((key) => presetViews(index, key as SectionKey));
    const wholes = (index?.groupsFor("all", 200) ?? [])
      .map((g): GroupView => ({ id: g.id, section: "all", name: g.name, owner: "preset", content: contentFromTemplate(g.items), specialty: g.specialty || undefined, general: g.tier < 2 }))
      .filter((g) => countItems(g.content) > 0);
    return [...sections, ...wholes];
  }, [index, offered]);
  // A preset the doctor saved as their own is listed once, as theirs.
  return useMemo(() => [...own, ...presets.filter((p) => !own.some((g) => sameTemplate(g, p)))], [own, presets]);
}

/** The templates to suggest in the editor, in the doctor's order. */
export function useTemplates(): { list: GroupView[] } {
  const { ui } = useEditor();
  return { list: useArranged(useAllTemplates((key) => offersSection(key, ui.specialty))) };
}

/** Apply, replace and take out a template, with the confirm and the message. */
export function useTemplateActions() {
  const { doc } = useEditor();
  const { toast } = useToast();

  /** A section's group replaces only its section. False when the doctor cancels. */
  const apply = async (t: GroupView, chosen: GroupContent, replace: boolean): Promise<boolean> => {
    const whole = t.section === "all";
    const { content, dropped } = allowedContent(chosen);
    if (dropped.length && !countItems(content)) {
      toast(`“${t.name}” was not added. ${leftOutText(dropped)}`, "err");
      return false;
    }
    if (replace && (whole ? !doc.isEmpty : doc.count(t.section as SectionKey) > 0)) {
      const what = whole ? `what is written now with “${t.name}”? Vitals and report values stay.` : `what is written in ${sectionLabel(t.section)} with “${t.name}”?`;
      if (!window.confirm(`Replace ${what}`)) return false;
    }
    const existing = replace && (whole || t.section === "rx") ? [] : doc.content.rx;
    if (!(await confirmSameGenericAdds(existing, content.rx))) return false;
    const n = doc.applyGroup(t.name, content, { replace: replace ? t.section : undefined, groupId: t.id });
    if (t.owner === "mine") markGroupUsed(t.id);
    const said = n ? `“${t.name}” applied: ${n} item${n === 1 ? "" : "s"}. Undo is in the bottom bar.` : `Everything ${dropped.length ? "else " : ""}in “${t.name}” is already written`;
    if (dropped.length) toast(`${said.replace(/\.?$/, ".")} ${leftOutText(dropped)}`, "err");
    else toast(said, n ? "ok" : "info");
    return true;
  };

  const takeOut = (t: GroupView) => {
    const n = doc.removeGroup(t.name, t.content, t.id);
    toast(`“${t.name}” removed${n ? `: ${n} item${n === 1 ? "" : "s"}` : ""}. Undo is in the bottom bar.`, "ok");
  };

  const status = (t: GroupView) => groupStatus(doc.content, allowedContent(t.content).content);
  const isApplied = (t: GroupView) => doc.content.groupsApplied.includes(t.id);

  return { apply, takeOut, status, isApplied };
}
