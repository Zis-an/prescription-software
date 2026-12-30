import { useEffect, useRef } from "react";
import { mountVoiceAssistant, type VoiceActResult, type VoiceClientAction, type VoiceContext } from "../../../shared/voice-assistant.mjs";
import { activeChamberId, request } from "../api/client";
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
  return { chamberId: activeChamberId(), patientId: /\/patients\/([^/?#]+)/.exec(window.location.pathname + window.location.hash)?.[1] };
}

/** The Bangla voice assistant's button in the header. */
export function VoiceAssistant() {
  const slot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const v = mountVoiceAssistant({
      api: (path, init) => request(path, init),
      mount: slot.current,
      compact: true,
      context,
      act: async (a) => (editor ? editor.act(a) : { ok: false, reply: "প্রেসক্রিপশনটি আর খোলা নেই। কাজটি করা হয়নি।" }),
      changed: () => void refreshQueue(),
    });
    return () => v.destroy();
  }, []);
  return <span ref={slot} style={{ display: "contents" }} />;
}
