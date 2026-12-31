import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { mountVoiceAssistant, type VoiceActResult, type VoiceClientAction, type VoiceContext } from "../../../shared/voice-assistant.mjs";
import { activeChamberId, getPatient, request } from "../api/client";
import { handOff } from "../editor/visit/handoff";
import { voicePadHints } from "../editor/visit/voicePad";
import { useAuth } from "../lib/auth";
import { openLiveScreen } from "../queue/api";
import { refreshQueue } from "../queue/store";

type EditorLink = { context: () => VoiceContext; act: (a: VoiceClientAction) => Promise<VoiceActResult> };
let editor: EditorLink | null = null;

/** The open prescription editor answers for itself while it is on screen. */
export function linkVoiceEditor(link: EditorLink): () => void {
  editor = link;
  return () => {
    if (editor === link) editor = null;
  };
}

function context(): VoiceContext {
  if (editor) return editor.context();
  const chamberId = activeChamberId();
  return {
    chamberId,
    patientId: /\/patients\/([^/?#]+)/.exec(window.location.pathname + window.location.hash)?.[1],
    ...voicePadHints({ chamberId }),
  };
}

async function waitForEditor() {
  const until = Date.now() + 4000;
  while (!editor && Date.now() < until) await new Promise((r) => setTimeout(r, 40));
  return editor;
}

const SAFE_PATH = /^\/(rx-editor|patients(?:\/[^/?#]+)?|queue(?:\/setup)?|appointments|reports|library|assistants|chambers|profile|my-items|billing|accounts|print-profiles)(?:\?q=[^#]*)?$/;

/** The Bangla voice assistant's button in the header. */
export function VoiceAssistant() {
  const slot = useRef<HTMLSpanElement>(null);
  const navigate = useNavigate();
  const { refresh, setChamber } = useAuth();
  const nav = useRef(navigate);
  const auth = useRef({ refresh, setChamber });
  nav.current = navigate;
  auth.current = { refresh, setChamber };

  useEffect(() => {
    const v = mountVoiceAssistant({
      api: (path, init) => request(path, init),
      mount: slot.current,
      compact: true,
      context,
      act: async (a) => {
        if (a.type === "open_page") {
          if (!SAFE_PATH.test(a.path)) return { ok: false, reply: "এই পাতা খোলা যায়নি।" };
          if (a.chamberId) {
            await auth.current.refresh();
            auth.current.setChamber(a.chamberId);
            window.dispatchEvent(new CustomEvent("cos:chambers-changed"));
          }
          nav.current(a.path);
          return { ok: true };
        }
        if (a.type === "switch_chamber") {
          auth.current.setChamber(a.chamberId);
          window.dispatchEvent(new CustomEvent("cos:chambers-changed"));
          return { ok: true };
        }
        if (a.type === "open_screen") {
          const chamberId = activeChamberId();
          if (!chamberId) return { ok: false, reply: "আগে একটা চেম্বার খুলুন।" };
          try {
            await openLiveScreen(chamberId, a.screenKey);
            return { ok: true };
          } catch {
            return { ok: false, reply: "ওয়েটিং স্ক্রিন খোলা যায়নি। Queue থেকে Live preview চাপুন।" };
          }
        }
        if (a.type === "open_rx") {
          if (editor?.context().patientId === a.patientId) return { ok: true };
          const patient = await getPatient(a.patientId).catch(() => null);
          if (!patient) return { ok: false, reply: "এই রোগীকে পাওয়া যায়নি।" };
          handOff({ patient, repeat: null });
          nav.current("/rx-editor", { state: { voiceRx: patient.id } });
          return { ok: true };
        }
        if (a.type === "add_medicine" || a.type === "add_rx_item" || a.type === "remove_rx_item" || a.type === "edit_rx_item" || a.type === "sign_print") {
          let link = editor;
          if (!link) {
            nav.current("/rx-editor");
            link = await waitForEditor();
          }
          if (!link) return { ok: false, reply: "প্রেসক্রিপশন খোলা যায়নি। আবার চেষ্টা করুন।" };
          return link.act(a);
        }
        if (editor) return editor.act(a);
        return { ok: false, reply: "প্রেসক্রিপশনটি আর খোলা নেই। কাজটি করা হয়নি।" };
      },
      changed: () => {
        void refreshQueue();
        void auth.current.refresh();
      },
    });
    return () => v.destroy();
  }, []);
  return <span ref={slot} style={{ display: "contents" }} />;
}
