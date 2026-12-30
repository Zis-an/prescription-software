import { COMMANDS } from "./commands.generated";

export type VoiceRole = "doctor" | "assistant" | "admin";
export type VoiceCommand = { code: string; title: string; roles: VoiceRole[]; slots: string[]; confirm: boolean; examples: string[] };

export function voiceRole(role: string): VoiceRole | null {
  if (role === "DOCTOR") return "doctor";
  if (role === "ASSISTANT") return "assistant";
  return role === "ADMIN" || role === "SUPER_ADMIN" ? "admin" : null;
}

export const commandsFor = (role: VoiceRole) => COMMANDS.filter((c) => c.roles.includes(role));
export const commandFor = (role: VoiceRole, code: unknown) => commandsFor(role).find((c) => c.code === code) ?? null;

/** Done by the doctor's open prescription editor, with its own safety checks. */
export const EDITOR_COMMANDS = new Set(["add_medicine", "sign_print"]);

/** Shown wherever the assistant is in use. */
export const CREDITS = [
  {
    use: "কথা শোনা",
    name: "Bangla Zipformer",
    by: "SayedShaun",
    url: "https://huggingface.co/SayedShaun/bangla-zipformer-onnx",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    note: "int8 version, used unchanged. Trained on IndicVoices, Kathbath and Shrutilipi (AI4Bharat), Vaani (IISc & ARTPARK), OpenSLR-53 and OpenSLR-37 (Google), Common Voice (Mozilla), FLEURS (Google) and BEN10. Runs with sherpa-onnx.",
  },
  {
    use: "মানে বোঝা",
    name: "Gemma 4 E4B",
    by: "Google",
    url: "https://ollama.com/library/gemma4",
    license: "Apache 2.0",
    licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
    note: "Runs with Ollama.",
  },
  {
    use: "কথা বলা",
    name: "Indic Tiny TTS: Bengali",
    by: "Sulabh Katiyar",
    url: "https://huggingface.co/sulabhkatiyar/indic-tiny-tts-bengali",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    note: "Used unchanged. Voice data: Rasa by AI4Bharat (Varadhan, Sankar, Raju, Khapra, INTERSPEECH 2024), CC BY 4.0. Vocoder: Vocos (MIT).",
  },
];
