import { useEffect, useRef } from "react";
import type { VoiceActResult, VoiceClientAction } from "../../../../shared/voice-assistant.mjs";
import { isBlocked, rxLimitProblem } from "../../catalog/blocklist";
import { linkVoiceEditor } from "../../components/VoiceAssistant";
import { getDialog } from "../../lib/dialog";
import { sharedWith } from "../../lib/ingredients";
import { getOrgPublicCached } from "../../lib/orgControls";
import { useAuth } from "../../lib/auth";
import type { RxLine } from "../content";
import { rxAlerts } from "../safety/rxSafety";
import { newAdvice } from "../sections/advice/model";
import { newChiefComplaint } from "../sections/chiefComplaint/model";
import { customItems } from "../sections/customSections/model";
import { mealOf, mealTime, newDietItem } from "../sections/dietChart/model";
import { newDiagnosis } from "../sections/diagnosis/model";
import { addDays } from "../sections/followUp/model";
import { todayIso } from "../sections/shared/padFormat";
import { newHistoryItem } from "../sections/history/model";
import { newInvestigation } from "../sections/investigation/model";
import { timesOf } from "../sections/medicine/childDose";
import { isTopical, joinSlots, parseSlots, timesDailyBn } from "../sections/medicine/dose";
import { formLabel, rxSigBn } from "../sections/medicine/format";
import { rxLineFromPick, unitForForm } from "../sections/medicine/model";
import { newFinding, VITALS_LINE_INDEX } from "../sections/onExamination/model";
import { newPhysioItem } from "../sections/physiotherapy/model";
import { editorSpecialty } from "../sections/specialties/doctorSpecialty";
import { DIAGRAMS } from "../sections/specialties/diagrams";
import { SPECIALTY_FORMS } from "../sections/specialties/forms";
import type { FormField, SpecialtyForm } from "../sections/specialties/forms/types";
import type { DiagramId } from "../sections/specialties/diagrams";
import { marksOf, offered, PICTURES } from "../sections/specialties/pictures/pictures";
import { newPlanItem } from "../sections/treatmentPlan/model";
import type { HxSubType, SectionKey, VitalKey } from "../sections/types";
import type { ListKey } from "../store/RxDocument";
import { useEditor } from "../store/context";
import { usePadProfile } from "../components/usePadProfile";
import { useVisitActions } from "./actions";
import { exactFirst, findLabel, like, same, vitalIn } from "./voiceLines";
import { voicePadHints } from "./voicePad";

const no = (reply: string): VoiceActResult => ({ ok: false, reply });
const describe = (l: RxLine) => `•  ${[formLabel(l.form), l.brand, l.strength].filter(Boolean).join(" ")}`;
const BANGLA = /[\u0980-\u09FF]/;
const HX = new Set<HxSubType>(["medical", "surgical", "drug", "allergy", "family", "personal", "investigation", "other"]);
const CORE: ListKey[] = ["cc", "hx", "oe", "inv", "dx", "plan", "adv", "physio", "diet", "rx"];
const already = (title: string) => no(`এই লাইনটি ${title} এ আগে থেকেই আছে।`);
type Wrote =
  | { at: "item"; section: ListKey; label: string; kind?: string }
  | { at: "fu"; text: string; before?: { days?: number; date?: string } }
  | { at: "glass"; text: string; before: string }
  | { at: "custom"; id: string; label: string }
  | { at: "form"; form: string; field: string; before: string; also?: { field: string; before: string } }
  | { at: "vital"; key: VitalKey; before: string }
  | { at: "rx"; brand: string; strength: string };

/** What was said goes on the line; what was not said keeps the doctor's usual dose, as a hand pick does. */
function spokenLine(a: Extract<VoiceClientAction, { type: "add_medicine" }>): RxLine {
  const line = rxLineFromPick(a.med);
  const slots = parseSlots(a.dose);
  if (a.blank) Object.assign(line, { dose: "", unit: unitForForm(line.form), duration: "", doseSource: "manual", confirmed: false });
  if (slots) {
    Object.assign(line, { dose: isTopical(line.form) ? timesDailyBn(timesOf(a.dose)) : joinSlots(slots), unit: unitForForm(line.form), doseSource: "manual", confirmed: true });
  }
  if (a.timing) line.timing = a.timing;
  else if (isTopical(line.form) && line.doseSource === "manual") line.timing = "";
  if (a.duration) line.duration = a.duration;
  return line;
}

function labelsOf(doc: { content: { oe: { findings: { label?: string }[] }; rx: { brand?: string }[] } & Record<string, unknown> }, key: ListKey): { label: string; i: number; kind?: string }[] {
  const list = key === "oe" ? doc.content.oe.findings : key === "rx" ? doc.content.rx : ((doc.content[key] as { label?: string }[]) ?? []);
  return list.map((x, i) => {
    const it = x as { brand?: string; label?: string; labelBn?: string; subType?: string; meal?: string };
    // Advice reads on the pad in Bangla when it has it: that is what the doctor says.
    const label = key === "rx" ? it.brand : key === "adv" ? it.labelBn || it.label : it.label;
    return { label: String(label ?? ""), i, kind: it.subType ?? it.meal };
  });
}

function writable(f: FormField): boolean {
  return f.kind === "text" || f.kind === "number" || f.kind === "date" || f.kind === "pick" || (f.kind === "chips" && !!f.free) || f.kind === "chips";
}

const PIC_CUE: [RegExp, string][] = [
  [/কান|পর্দা|ear drum|eardrum|tympan/i, "drumBoth"],
  [/টনসিল|tonsil/i, "tonsils"],
  [/স্বরযন্ত্র|ল্যারিংক্স|larynx|vocal/i, "larynx"],
  [/থাইরয়েড|thyroid/i, "thyroid"],
  [/রেটিনা|ফান্ডাস|fundus|retina/i, "fundus"],
  [/চোখ|কর্নিয়া|\beye\b|cornea/i, "eyeFront"],
  [/করোনারি|হার্ট|coronary|\bheart\b/i, "coronary"],
  [/ফুসফুস|বুক|chest|lung/i, "chest"],
  [/পেট|abdomen|belly/i, "abdomen"],
  [/মেরুদণ্ড|মেরু|spine/i, "spine"],
  [/হাঁটু|knee/i, "knee"],
  [/হাত|hands|finger/i, "hands"],
  [/পায়ের তলা|সোল|sole|ulcer/i, "soles"],
  [/মস্তিষ্ক|ব্রেইন|brain/i, "brain"],
];

function pictureIn(said: string): string | null {
  const lower = said.toLowerCase();
  const named = PICTURES.find((p) => lower.includes(DIAGRAMS[p.id].title.toLowerCase()) || p.words.split(/\s+/).some((w) => w.length > 3 && lower.includes(w)));
  return named?.id ?? PIC_CUE.find(([re]) => re.test(said))?.[1] ?? null;
}

function formField(form: SpecialtyForm, sheet: Record<string, string>, text?: string): FormField | undefined {
  const fields = form.blocks.flatMap((b) => b.fields);
  if (!text) return fields.find((f) => sheet[f.id]?.trim());
  return (
    fields.find((f) => sheet[f.id]?.trim() && like(sheet[f.id], text)) ??
    fields.find((f) => sheet[f.id]?.trim() && f.label.length > 2 && f.label !== "Note" && f.label !== "Picture" && like(f.label, text))
  );
}

const FORM_CUE: Record<string, [RegExp, string][]> = {
  "ent-exam": [
    [/কানের?\s*পর্দা|কান|\b(?:tympan|eardrum|drum)\b/i, "drum"],
    [/টনসিল|tonsil/i, "tonsils"],
    [/স্বরযন্ত্র|ল্যারিংক্স|larynx|vocal/i, "larynx"],
    [/নাকের হাড়|সেপ্টাম|septum|\bnose\b/i, "septum"],
    [/থাইরয়েড|thyroid/i, "thyroid"],
  ],
};

function blockIn(form: SpecialtyForm, said: string) {
  const lower = said.toLowerCase();
  const titled = form.blocks.find((b) => lower.includes(b.title.toLowerCase()));
  if (titled) return titled;
  const id = FORM_CUE[form.id]?.find(([re]) => re.test(said))?.[1];
  if (id) return form.blocks.find((b) => b.id === id);
  return form.blocks.find((b) => b.title.split(/[^A-Za-z]+/).some((w) => w.length > 3 && lower.includes(w.toLowerCase())));
}

function writeForm(
  doc: { content: { specialty?: Record<string, Record<string, string>> }; setSpecialtyField: (a: string, b: string, c: string) => void },
  form: SpecialtyForm,
  said: string,
  specialty?: string | null,
): { field: string; before: string; also?: { field: string; before: string } } | null {
  const sheet = doc.content.specialty?.[form.id] ?? {};
  if (form.id === "exam-pictures") {
    const chosen = PICTURES.find((p) => sheet[p.id])?.id;
    const id = pictureIn(said) ?? chosen ?? offered(editorSpecialty(specialty), sheet).own[0]?.id ?? PICTURES[0].id;
    const field = `${id}Note`;
    const before = sheet[field] ?? "";
    const value = before && !same(before, said) ? `${before} · ${said}` : said;
    if (!same(before, value)) doc.setSpecialtyField(form.id, field, value);
    const show = sheet[id] ? undefined : { field: id, before: "" };
    if (show) doc.setSpecialtyField(form.id, id, "Show");
    return { field, before, ...(show ? { also: show } : {}) };
  }
  const fields = form.blocks.flatMap((b) => b.fields).filter(writable);
  const named = fields.find((f) => !/^(note|picture|diagram|finding)$/i.test(f.label) && said.toLowerCase().includes(f.label.toLowerCase()) && f.label.length > 2);
  const option = fields.find((f) => f.options?.some((o) => same(o, said) || said.toLowerCase().includes(o.toLowerCase())));
  const block = blockIn(form, said);
  const note = block?.fields.find((f) => f.kind === "text");
  const empty = fields.find((f) => (f.kind === "text" || f.kind === "number" || f.kind === "pick") && !sheet[f.id]);
  const field = named ?? option ?? note ?? empty ?? fields.find((f) => f.kind === "text") ?? fields[0];
  if (!field) return null;
  const before = sheet[field.id] ?? "";
  let value = said;
  if (option && field === option) {
    const hit = option.options!.find((o) => same(o, said) || said.toLowerCase().includes(o.toLowerCase()));
    if (hit) value = field.kind === "multi" ? [...new Set([...(before ? before.split("|") : []), hit])].join("|") : hit;
  } else if (before && field.kind === "text" && !same(before, said)) value = `${before} · ${said}`;
  if (same(before, value)) return { field: field.id, before };
  doc.setSpecialtyField(form.id, field.id, value);
  return { field: field.id, before };
}

/** Lets the voice assistant add, change and remove pad lines, add medicines, and sign and print. */
export function useVoiceEditor(chamberId: string) {
  const { doc, ui, visit, drafts } = useEditor();
  const actions = useVisitActions();
  const { session } = useAuth();
  const profile = usePadProfile(chamberId);
  const last = useRef<Wrote[][]>([]);
  const lastPad = useRef(-1);
  const now = useRef({ actions, chamberId, profile, specialty: session?.doctor?.specialty });
  now.current = { actions, chamberId, profile, specialty: session?.doctor?.specialty };

  useEffect(() => {
    const remember = (rows: Wrote[]) => {
      if (rows.length) last.current = [...last.current.slice(-8), rows];
    };

    const addLine = (section: string, text: string, history?: string, meal?: string): VoiceActResult & { wrote?: Wrote } => {
      const bangla = BANGLA.test(text);
      if (section.startsWith("custom:")) {
        const id = section.slice(7);
        const items = customItems(doc.content, id);
        if (items.some((x) => same(x.label, text))) return already("এই সেকশন");
        doc.addCustomItem(id, text);
        return { ok: true, wrote: { at: "custom", id, label: text } };
      }
      if (section.startsWith("form:")) {
        const form = SPECIALTY_FORMS.find((f) => f.id === section.slice(5));
        if (!form) return no("এই ফর্মটি খুঁজে পাইনি।");
        const was = JSON.stringify(doc.content.specialty?.[form.id] ?? {});
        const wrote = writeForm(doc, form, text, now.current.specialty);
        if (!wrote) return no("এই ফর্মে কথায় লেখা যায় না।");
        ui.open(form.section, `form:${form.id}`);
        // Only an unchanged form had it already; anything written must stay undoable.
        if (JSON.stringify(doc.content.specialty?.[form.id] ?? {}) === was) return already(form.title);
        return { ok: true, wrote: { at: "form", form: form.id, field: wrote.field, before: wrote.before, ...(wrote.also ? { also: wrote.also } : {}) } };
      }
      if (section === "cc") {
        const item = newChiefComplaint(text);
        if (doc.indexOf("cc", item) >= 0) {
          ui.open("cc", "list", doc.indexOf("cc", item));
          return already("চিফ কমপ্লেইন");
        }
        ui.open("cc", "list", doc.addItem("cc", item));
        return { ok: true, wrote: { at: "item", section: "cc", label: text } };
      }
      if (section === "hx") {
        const sub = HX.has(history as HxSubType) ? (history as HxSubType) : "medical";
        const item = newHistoryItem(sub, text);
        if (doc.indexOf("hx", item) >= 0) {
          ui.open("hx", `hx:${sub}`, doc.indexOf("hx", item));
          return already("হিস্টরি");
        }
        ui.open("hx", `hx:${sub}`, doc.addItem("hx", item));
        return { ok: true, wrote: { at: "item", section: "hx", label: text, kind: sub } };
      }
      if (section === "oe") {
        const vital = vitalIn(text);
        if (vital) {
          const before = doc.content.oe.vitals[vital.key] ?? "";
          if (before === vital.value) {
            ui.open("oe", "list", VITALS_LINE_INDEX);
            return already("পরীক্ষা");
          }
          doc.setVital(vital.key, vital.value);
          ui.open("oe", "list", VITALS_LINE_INDEX);
          return { ok: true, wrote: { at: "vital", key: vital.key, before } };
        }
        const item = newFinding(text);
        if (doc.indexOf("oe", item) >= 0) {
          ui.open("oe", "list", doc.indexOf("oe", item));
          return already("পরীক্ষা");
        }
        ui.open("oe", "list", doc.addItem("oe", item));
        return { ok: true, wrote: { at: "item", section: "oe", label: text } };
      }
      if (section === "inv") {
        const item = newInvestigation(text);
        if (doc.indexOf("inv", item) >= 0) {
          ui.open("inv", "list", doc.indexOf("inv", item));
          return already("ইনভেস্টিগেশন");
        }
        ui.open("inv", "list", doc.addItem("inv", item));
        return { ok: true, wrote: { at: "item", section: "inv", label: text } };
      }
      if (section === "dx") {
        const item = newDiagnosis(text);
        if (doc.indexOf("dx", item) >= 0) {
          ui.open("dx", "list", doc.indexOf("dx", item));
          return already("ডায়াগনোসিস");
        }
        ui.open("dx", "list", doc.addItem("dx", item));
        return { ok: true, wrote: { at: "item", section: "dx", label: text } };
      }
      if (section === "plan") {
        const item = newPlanItem(text);
        if (doc.indexOf("plan", item) >= 0) {
          ui.open("plan", "list", doc.indexOf("plan", item));
          return already("ট্রিটমেন্ট প্ল্যান");
        }
        ui.open("plan", "list", doc.addItem("plan", item));
        return { ok: true, wrote: { at: "item", section: "plan", label: text } };
      }
      if (section === "adv") {
        const item = bangla ? newAdvice(text, text) : newAdvice(text);
        if (doc.indexOf("adv", item) >= 0) {
          ui.open("adv", "list", doc.indexOf("adv", item));
          return already("অ্যাডভাইস");
        }
        ui.open("adv", "list", doc.addItem("adv", item));
        return { ok: true, wrote: { at: "item", section: "adv", label: text } };
      }
      if (section === "fu") {
        const texts = doc.content.fu?.texts ?? [];
        if (texts.some((x) => same(x, text))) {
          ui.open("fu");
          return already("ফলোআপ");
        }
        const days = /দিন/.test(text) ? Number((/(\d+)|([০-৯]+)/.exec(text)?.[0] ?? "").replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6))) : NaN;
        const dated = days > 0 && days < 400;
        const before = { days: doc.content.fu?.days, date: doc.content.fu?.date };
        doc.setFollowUp({
          texts: [...texts, text],
          ...(dated ? { days, date: addDays(todayIso(), days) } : {}),
        });
        ui.open("fu");
        return { ok: true, wrote: { at: "fu", text, ...(dated ? { before } : {}) } };
      }
      if (section === "physio") {
        const item = newPhysioItem(text);
        if (doc.indexOf("physio", item) >= 0) {
          ui.open("physio", "list", doc.indexOf("physio", item));
          return already("ফিজিওথেরাপি");
        }
        ui.open("physio", "list", doc.addItem("physio", item));
        return { ok: true, wrote: { at: "item", section: "physio", label: text } };
      }
      if (section === "diet") {
        const mealName = meal || "breakfast";
        const item = newDietItem(mealName, mealTime(doc.content, mealName) || mealOf(mealName).time, { label: text, ...(bangla ? { labelBn: text } : {}) });
        if (doc.indexOf("diet", item) >= 0) {
          ui.open("diet", "list", doc.indexOf("diet", item));
          return already("ডায়েট");
        }
        ui.open("diet", "list", doc.addItem("diet", item));
        return { ok: true, wrote: { at: "item", section: "diet", label: text, kind: mealName } };
      }
      if (section === "glass") {
        const had = doc.content.specialty?.["eye-glass"]?.remarks ?? "";
        if (same(had, text)) {
          ui.open("glass");
          return already("চশমা");
        }
        doc.setSpecialtyField("eye-glass", "remarks", had ? `${had} · ${text}` : text);
        ui.open("glass");
        return { ok: true, wrote: { at: "glass", text, before: had } };
      }
      return no("এই সেকশনে কথায় যোগ করা যায় না।");
    };

    const undoWrote = (row: Wrote): boolean => {
      if (row.at === "item") {
        const i = labelsOf(doc, row.section).find((x) => same(x.label, row.label) && (!row.kind || x.kind === row.kind))?.i;
        if (i == null) return false;
        doc.removeItem(row.section, i);
        return true;
      }
      if (row.at === "fu") {
        const texts = (doc.content.fu?.texts ?? []).filter((x) => !same(x, row.text));
        doc.setFollowUp({ ...(doc.content.fu ?? { texts: [] }), ...row.before, texts });
        return true;
      }
      if (row.at === "glass") {
        doc.setSpecialtyField("eye-glass", "remarks", row.before);
        return true;
      }
      if (row.at === "custom") {
        const i = customItems(doc.content, row.id).findIndex((x) => same(x.label, row.label));
        if (i < 0) return false;
        doc.removeCustomItem(row.id, i);
        return true;
      }
      if (row.at === "form") {
        doc.setSpecialtyField(row.form, row.field, row.before);
        if (row.also) doc.setSpecialtyField(row.form, row.also.field, row.also.before);
        return true;
      }
      if (row.at === "vital") {
        doc.setVital(row.key, row.before);
        return true;
      }
      const i = doc.content.rx.findIndex((x) => same(x.brand, row.brand) && same(x.strength, row.strength));
      if (i < 0) return false;
      doc.removeItem("rx", i);
      return true;
    };

    const removeNamed = (section: string | undefined, text: string | undefined, lastOnly: boolean): VoiceActResult => {
      if (lastOnly || (!text && !section)) {
        const batch = last.current.pop();
        if (!batch?.length) return no("সরানোর মতো শেষ লাইন মনে নেই। কোন সেকশন আর লাইন বলুন।");
        const ok = [...batch].reverse().map(undoWrote).every(Boolean);
        return ok ? { ok: true, reply: "শেষে যে লাইন যোগ হয়েছিল, সেটা সরিয়েছি।" } : no("সেই লাইন আর প্যাডে নেই।");
      }
      if (section?.startsWith("custom:")) {
        const id = section.slice(7);
        const items = customItems(doc.content, id);
        const i = text ? items.findIndex((x) => like(x.label, text)) : items.length - 1;
        if (i < 0) return no("এই লাইনটি পাইনি।");
        doc.removeCustomItem(id, i);
        return { ok: true };
      }
      if (section?.startsWith("form:")) {
        const form = SPECIALTY_FORMS.find((f) => f.id === section.slice(5));
        if (!form) return no("এই ফর্মটি খুঁজে পাইনি।");
        const sheet = doc.content.specialty?.[form.id] ?? {};
        const field = formField(form, sheet, text);
        if (!field || !sheet[field.id]?.trim()) return no("এই ফর্মে সরানোর মতো লেখা পাইনি।");
        doc.setSpecialtyField(form.id, field.id, "");
        if (form.id === "exam-pictures" && field.id.endsWith("Note")) {
          const id = field.id.slice(0, -4);
          if (sheet[id] && !marksOf({ ...sheet, [field.id]: "" }, id as DiagramId).length) doc.setSpecialtyField(form.id, id, "");
        }
        ui.open(form.section, `form:${form.id}`);
        return { ok: true };
      }
      if (section === "fu") {
        const texts = doc.content.fu?.texts ?? [];
        const next = text ? texts.filter((x) => !like(x, text)) : texts.slice(0, -1);
        if (next.length === texts.length) return no("এই লাইনটি পাইনি।");
        doc.setFollowUp({ ...(doc.content.fu ?? { texts: [] }), texts: next });
        ui.open("fu");
        return { ok: true };
      }
      if (section === "glass") {
        doc.setSpecialtyField("eye-glass", "remarks", "");
        ui.open("glass");
        return { ok: true };
      }
      const keys = section && CORE.includes(section as ListKey) ? [section as ListKey] : exactFirst(CORE, (k) => labelsOf(doc, k), text);
      for (const key of keys) {
        const rows = labelsOf(doc, key);
        if (!rows.length) continue;
        const i = text ? findLabel(rows, text) : rows[rows.length - 1].i;
        if (i === "many") return no("একাধিক লাইন মিলেছে। পুরো লাইনটা বলুন।");
        if (i == null) continue;
        doc.removeItem(key, i);
        if (key !== "rx") ui.open(key as SectionKey, "list");
        return { ok: true };
      }
      if (text) {
        for (const [id, items] of Object.entries(doc.content.custom ?? {})) {
          const i = items.findIndex((x) => like(x.label, text));
          if (i >= 0) {
            doc.removeCustomItem(id, i);
            return { ok: true };
          }
        }
      }
      return no("এই লাইনটি পাইনি।");
    };

    const editNamed = (section: string | undefined, old: string, next: string): VoiceActResult => {
      const bangla = BANGLA.test(next);
      if (section?.startsWith("custom:")) {
        const id = section.slice(7);
        const i = customItems(doc.content, id).findIndex((x) => like(x.label, old));
        if (i < 0) return no("এই লাইনটি পাইনি।");
        doc.updateCustomItem(id, i, { label: next });
        return { ok: true };
      }
      if (section?.startsWith("form:")) {
        const form = SPECIALTY_FORMS.find((f) => f.id === section.slice(5));
        if (!form) return no("এই ফর্মটি খুঁজে পাইনি।");
        const sheet = doc.content.specialty?.[form.id] ?? {};
        const field = formField(form, sheet, old);
        if (!field) return no("এই ফর্মে সেই লেখা পাইনি।");
        doc.setSpecialtyField(form.id, field.id, next);
        ui.open(form.section, `form:${form.id}`);
        return { ok: true };
      }
      // A medicine is swapped on screen, so its generic and safety checks stay right.
      if (section === "rx") return no("ওষুধ কথায় বদলানো যায় না। পর্দা থেকে বদলান।");
      const keys = section && CORE.includes(section as ListKey) ? [section as ListKey] : exactFirst(CORE.filter((k) => k !== "rx"), (k) => labelsOf(doc, k), old);
      if (section === "fu" || !section) {
        const texts = doc.content.fu?.texts ?? [];
        let i = texts.findIndex((x) => same(x, old));
        if (i < 0 && (section || !keys.some((k) => labelsOf(doc, k).some((r) => same(r.label, old))))) i = texts.findIndex((x) => like(x, old));
        if (i >= 0) {
          const copy = texts.slice();
          copy[i] = next;
          doc.setFollowUp({ ...(doc.content.fu ?? { texts: [] }), texts: copy });
          ui.open("fu");
          return { ok: true };
        }
      }
      if (section === "glass") {
        doc.setSpecialtyField("eye-glass", "remarks", next);
        ui.open("glass");
        return { ok: true };
      }
      for (const key of keys) {
        const i = findLabel(labelsOf(doc, key), old);
        if (i === "many") return no("একাধিক লাইন মিলেছে। পুরো লাইনটা বলুন।");
        if (i == null) continue;
        doc.updateItem(key, i, { label: next, ...(key === "adv" || key === "diet" ? { labelBn: bangla ? next : undefined } : {}) } as never);
        ui.open(key as SectionKey, "list", i);
        return { ok: true };
      }
      return no("এই লাইনটি পাইনি।");
    };

    const act = async (a: VoiceClientAction): Promise<VoiceActResult> => {
      if (visit.busy || visit.dialog) return no("পর্দায় অন্য একটি কাজ খোলা আছে। আগে সেটা শেষ করুন।");
      const patientId = visit.patient?.id;
      // What was said for another visit is never undone on this one.
      if (lastPad.current !== drafts.padId) {
        last.current = [];
        lastPad.current = drafts.padId;
      }

      if (a.type !== "add_medicine" && a.type !== "add_rx_item" && a.type !== "remove_rx_item" && a.type !== "edit_rx_item" && a.type !== "sign_print") {
        return no("এই কাজটি প্রেসক্রিপশন থেকে করা হয়নি।");
      }
      if (a.type === "add_rx_item") {
        const lines = (a.texts?.length ? a.texts : [a.text]).map((s) => s.trim()).filter(Boolean);
        if (!lines.length) return no("কী যোগ করব?");
        const wrote: Wrote[] = [];
        let refused: VoiceActResult | null = null;
        for (const line of lines) {
          const got = addLine(a.section, line, a.history, a.meal);
          if (!got.ok) {
            refused = got;
            if (!wrote.length) return got;
            break;
          }
          if (got.wrote) wrote.push(got.wrote);
        }
        remember(wrote);
        if (refused && wrote.length) return { ok: true, reply: `${wrote.length}টি লাইন যোগ করেছি। বাকিটা আগে থেকেই আছে।` };
        return { ok: true };
      }
      if (a.type === "remove_rx_item") return removeNamed(a.section, a.text, !!a.last);
      if (a.type === "edit_rx_item") return editNamed(a.section, a.text, a.next);
      if (a.type === "sign_print") {
        if (!patientId || patientId !== a.patientId) return no("পর্দায় এখন অন্য রোগী খোলা। সাইন করা হয়নি।");
        if (!getOrgPublicCached().features.print) return no("প্রিন্ট করা বন্ধ রাখা আছে। সাইন করা হয়নি।");
        const saved = await now.current.actions.save();
        if (!saved) return no("সাইন করা হয়নি। পর্দায় কারণটা দেখুন।");
        visit.close();
        void now.current.actions.print(saved);
        return { ok: true };
      }

      if (getOrgPublicCached().features.medicineSearch === false) return no("ওষুধ খোঁজা বন্ধ রাখা আছে।");
      if (isBlocked(a.med)) return no("এই ওষুধটি অ্যাডমিন বন্ধ করে রেখেছেন।");
      const line = spokenLine(a);
      const there = doc.indexOf("rx", line);
      if (there >= 0) {
        ui.open("rx", "list", there);
        return no("এই ওষুধটি প্রেসক্রিপশনে আগে থেকেই আছে। কিছু বদলাইনি।");
      }
      if (rxLimitProblem([...doc.content.rx, line])) return no("একটি প্রেসক্রিপশনে এর বেশি ওষুধ দেওয়া যায় না।");
      const shared = sharedWith(line.generic, doc.content.rx.slice());
      if (shared.lines.length) {
        const names = shared.names.join(", ");
        const before = shared.lines.map((l) => [describe(l), rxSigBn(l)].filter(Boolean).join("  —  "));
        const go = await getDialog().confirm(
          `${names} is already added:\n${before.join("\n")}\n\nYou are adding:\n${describe(line)}\n\nDo you want to add it anyway?`,
          { title: `Same generic: ${names}`, confirmText: "Add anyway", cancelText: "Don't add", focusCancel: true },
        );
        if (!go) return no("ঠিক আছে, যোগ করিনি।");
        if (visit.patient?.id !== patientId) return no("পর্দায় এখন অন্য রোগী খোলা। ওষুধ যোগ করা হয়নি।");
      }
      const at = doc.addItem("rx", line);
      ui.open("rx", "list", at);
      remember([{ at: "rx", brand: line.brand, strength: line.strength }]);
      const alert = rxAlerts(visit.patient, doc.content).find((x) => x.line === at && (x.severity === "high" || x.severity === "medium"));
      if (alert) return { ok: true, reply: "ওষুধটি যোগ করেছি, তবে একটি সতর্কতা আছে। পর্দায় দেখে নিন।"};
      if (!a.dose && !a.blank && line.dose) return { ok: true, reply: "ওষুধটি আপনার সাধারণ ডোজ দিয়ে যোগ করেছি। পর্দায় দেখে নিন।" };
      if (!a.blank && !line.dose) return { ok: true, reply: "ওষুধটি যোগ করেছি। ডোজটা পর্দায় লিখে দিন।" };
      return { ok: true };
    };
    return linkVoiceEditor({
      context: () => ({
        chamberId: visit.chamberId || now.current.chamberId,
        patientId: visit.patient?.id,
        editor: true,
        ...voicePadHints({
          chamberId: visit.chamberId || now.current.chamberId,
          specialty: now.current.specialty,
          profile: now.current.profile,
          content: doc.content,
        }),
      }),
      act,
    });
  }, [doc, ui, visit, drafts]);
}
