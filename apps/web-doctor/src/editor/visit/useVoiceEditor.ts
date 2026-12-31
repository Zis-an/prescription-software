import { useEffect, useRef } from "react";
import type { VoiceActResult, VoiceClientAction } from "../../../../shared/voice-assistant.mjs";
import { isBlocked, rxLimitProblem } from "../../catalog/blocklist";
import { linkVoiceEditor } from "../../components/VoiceAssistant";
import { getDialog } from "../../lib/dialog";
import { sharedWith } from "../../lib/ingredients";
import { getOrgPublicCached } from "../../lib/orgControls";
import type { RxLine } from "../content";
import { rxAlerts } from "../safety/rxSafety";
import { newAdvice } from "../sections/advice/model";
import { newChiefComplaint } from "../sections/chiefComplaint/model";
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
import { newPlanItem } from "../sections/treatmentPlan/model";
import type { HxSubType, VitalKey } from "../sections/types";
import { useEditor } from "../store/context";
import { useVisitActions } from "./actions";

const no = (reply: string): VoiceActResult => ({ ok: false, reply });
const describe = (l: RxLine) => `•  ${[formLabel(l.form), l.brand, l.strength].filter(Boolean).join(" ")}`;
const BANGLA = /[\u0980-\u09FF]/;
const HX = new Set<HxSubType>(["medical", "surgical", "drug", "allergy", "family", "personal", "investigation", "other"]);
const already = (title: string) => no(`এই লাইনটি ${title} এ আগে থেকেই আছে।`);

function vitalIn(text: string): { key: VitalKey; value: string } | null {
  const bp = /(\d{2,3})\s*\/\s*(\d{2,3})/.exec(text);
  if (bp) return { key: "bp", value: `${bp[1]}/${bp[2]}` };
  const n = /(\d+(?:\.\d+)?)/.exec(text)?.[1];
  if (!n) return null;
  if (/পালস|নাড়ি|নাড়ী|পাল্স|\bpulse\b/i.test(text)) return { key: "pulse", value: n };
  if (/ওজন|\bweight\b/i.test(text)) return { key: "weight", value: n };
  if (/উচ্চতা|\bheight\b/i.test(text)) return { key: "height", value: n };
  if (/তাপমাত্রা|জ্বর|\btemp/i.test(text)) return { key: "temp", value: n };
  if (/অক্সিজেন|spo2/i.test(text)) return { key: "spo2", value: n };
  if (/শ্বাস|\brr\b/i.test(text)) return { key: "rr", value: n };
  if (/সুগার|আরবিএস|\brbs\b/i.test(text)) return { key: "rbs", value: n };
  return null;
}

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

/** Lets the voice assistant add pad lines and medicines, and sign and print, through the same checks as the buttons. */
export function useVoiceEditor(chamberId: string) {
  const { doc, ui, visit } = useEditor();
  const actions = useVisitActions();
  const now = useRef({ actions, chamberId });
  now.current = { actions, chamberId };

  useEffect(() => {
    const act = async (a: VoiceClientAction): Promise<VoiceActResult> => {
      if (visit.busy || visit.dialog) return no("পর্দায় অন্য একটি কাজ খোলা আছে। আগে সেটা শেষ করুন।");
      const patientId = visit.patient?.id;

      if (a.type !== "add_medicine" && a.type !== "add_rx_item" && a.type !== "sign_print") return no("এই কাজটি প্রেসক্রিপশন থেকে করা হয়নি।");
      if (a.type === "add_rx_item") {
        const text = a.text.trim();
        if (!text) return no("কী যোগ করব?");
        const bangla = BANGLA.test(text);
        if (a.section === "cc") {
          const item = newChiefComplaint(text);
          if (doc.indexOf("cc", item) >= 0) {
            ui.open("cc", "list", doc.indexOf("cc", item));
            return already("চিফ কমপ্লেইন");
          }
          ui.open("cc", "list", doc.addItem("cc", item));
          return { ok: true };
        }
        if (a.section === "hx") {
          const sub = HX.has(a.history as HxSubType) ? (a.history as HxSubType) : "medical";
          const item = newHistoryItem(sub, text);
          if (doc.indexOf("hx", item) >= 0) {
            ui.open("hx", `hx:${sub}`, doc.indexOf("hx", item));
            return already("হিস্টরি");
          }
          ui.open("hx", `hx:${sub}`, doc.addItem("hx", item));
          return { ok: true };
        }
        if (a.section === "oe") {
          const vital = vitalIn(text);
          if (vital) {
            if (doc.content.oe.vitals[vital.key] === vital.value) {
              ui.open("oe", "list", VITALS_LINE_INDEX);
              return already("পরীক্ষা");
            }
            doc.setVital(vital.key, vital.value);
            ui.open("oe", "list", VITALS_LINE_INDEX);
            return { ok: true };
          }
          const item = newFinding(text);
          if (doc.indexOf("oe", item) >= 0) {
            ui.open("oe", "list", doc.indexOf("oe", item));
            return already("পরীক্ষা");
          }
          ui.open("oe", "list", doc.addItem("oe", item));
          return { ok: true };
        }
        if (a.section === "inv") {
          const item = newInvestigation(text);
          if (doc.indexOf("inv", item) >= 0) {
            ui.open("inv", "list", doc.indexOf("inv", item));
            return already("ইনভেস্টিগেশন");
          }
          ui.open("inv", "list", doc.addItem("inv", item));
          return { ok: true };
        }
        if (a.section === "dx") {
          const item = newDiagnosis(text);
          if (doc.indexOf("dx", item) >= 0) {
            ui.open("dx", "list", doc.indexOf("dx", item));
            return already("ডায়াগনোসিস");
          }
          ui.open("dx", "list", doc.addItem("dx", item));
          return { ok: true };
        }
        if (a.section === "plan") {
          const item = newPlanItem(text);
          if (doc.indexOf("plan", item) >= 0) {
            ui.open("plan", "list", doc.indexOf("plan", item));
            return already("ট্রিটমেন্ট প্ল্যান");
          }
          ui.open("plan", "list", doc.addItem("plan", item));
          return { ok: true };
        }
        if (a.section === "adv") {
          const item = bangla ? newAdvice(text, text) : newAdvice(text);
          if (doc.indexOf("adv", item) >= 0) {
            ui.open("adv", "list", doc.indexOf("adv", item));
            return already("অ্যাডভাইস");
          }
          ui.open("adv", "list", doc.addItem("adv", item));
          return { ok: true };
        }
        if (a.section === "fu") {
          const texts = doc.content.fu?.texts ?? [];
          if (texts.some((x) => x.trim().toLowerCase() === text.toLowerCase())) {
            ui.open("fu");
            return already("ফলোআপ");
          }
          const days = /দিন/.test(text) ? Number((/(\d+)|([০-৯]+)/.exec(text)?.[0] ?? "").replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6))) : NaN;
          doc.setFollowUp({
            texts: [...texts, text],
            ...(days > 0 && days < 400 ? { days, date: addDays(todayIso(), days) } : {}),
          });
          ui.open("fu");
          return { ok: true };
        }
        if (a.section === "physio") {
          const item = newPhysioItem(text);
          if (doc.indexOf("physio", item) >= 0) {
            ui.open("physio", "list", doc.indexOf("physio", item));
            return already("ফিজিওথেরাপি");
          }
          ui.open("physio", "list", doc.addItem("physio", item));
          return { ok: true };
        }
        if (a.section === "diet") {
          const meal = a.meal || "breakfast";
          const item = newDietItem(meal, mealTime(doc.content, meal) || mealOf(meal).time, { label: text, ...(bangla ? { labelBn: text } : {}) });
          if (doc.indexOf("diet", item) >= 0) {
            ui.open("diet", "list", doc.indexOf("diet", item));
            return already("ডায়েট");
          }
          ui.open("diet", "list", doc.addItem("diet", item));
          return { ok: true };
        }
        if (a.section === "glass") {
          const had = doc.content.specialty?.["eye-glass"]?.remarks ?? "";
          if (had.trim().toLowerCase() === text.toLowerCase()) {
            ui.open("glass");
            return already("চশমা");
          }
          doc.setSpecialtyField("eye-glass", "remarks", had ? `${had} · ${text}` : text);
          ui.open("glass");
          return { ok: true };
        }
        return no("এই সেকশনে কথায় যোগ করা যায় না।");
      }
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
      const alert = rxAlerts(visit.patient, doc.content).find((x) => x.line === at && (x.severity === "high" || x.severity === "medium"));
      if (alert) return { ok: true, reply: "ওষুধটি যোগ করেছি, তবে একটি সতর্কতা আছে। পর্দায় দেখে নিন।" };
      if (!a.dose && !a.blank && line.dose) return { ok: true, reply: "ওষুধটি আপনার সাধারণ ডোজ দিয়ে যোগ করেছি। পর্দায় দেখে নিন।" };
      if (!a.blank && !line.dose) return { ok: true, reply: "ওষুধটি যোগ করেছি। ডোজটা পর্দায় লিখে দিন।" };
      return { ok: true };
    };
    return linkVoiceEditor({
      context: () => ({ chamberId: visit.chamberId || now.current.chamberId, patientId: visit.patient?.id, editor: true }),
      act,
    });
  }, [doc, ui, visit]);
}
