import { useEffect, useRef } from "react";
import type { VoiceActResult, VoiceClientAction } from "../../../../shared/voice-assistant.mjs";
import { isBlocked, rxLimitProblem } from "../../catalog/blocklist";
import { linkVoiceEditor } from "../../components/VoiceAssistant";
import { getDialog } from "../../lib/dialog";
import { sharedWith } from "../../lib/ingredients";
import { getOrgPublicCached } from "../../lib/orgControls";
import type { RxLine } from "../content";
import { rxAlerts } from "../safety/rxSafety";
import { timesOf } from "../sections/medicine/childDose";
import { isTopical, joinSlots, parseSlots, timesDailyBn } from "../sections/medicine/dose";
import { formLabel, rxSigBn } from "../sections/medicine/format";
import { rxLineFromPick, unitForForm } from "../sections/medicine/model";
import { useEditor } from "../store/context";
import { useVisitActions } from "./actions";

const no = (reply: string): VoiceActResult => ({ ok: false, reply });
const describe = (l: RxLine) => `•  ${[formLabel(l.form), l.brand, l.strength].filter(Boolean).join(" ")}`;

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

/** Lets the voice assistant add a medicine and sign and print, through the same checks as the buttons. */
export function useVoiceEditor(chamberId: string) {
  const { doc, ui, visit } = useEditor();
  const actions = useVisitActions();
  const now = useRef({ actions, chamberId });
  now.current = { actions, chamberId };

  useEffect(() => {
    const act = async (a: VoiceClientAction): Promise<VoiceActResult> => {
      if (visit.busy || visit.dialog) return no("পর্দায় অন্য একটি কাজ খোলা আছে। আগে সেটা শেষ করুন।");
      const patientId = visit.patient?.id;

      if (a.type !== "add_medicine" && a.type !== "sign_print") return no("এই কাজটি প্রেসক্রিপশন থেকে করা হয়নি।");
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
