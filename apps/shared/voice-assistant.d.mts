export type VoiceClientAction =
  | {
      type: "add_medicine";
      med: { id: string; brand: string; generic: string; strength: string; form: string };
      dose: string;
      timing: string;
      duration: string;
      blank?: boolean;
    }
  | { type: "add_rx_item"; section: string; text: string; texts?: string[]; history?: string; meal?: string }
  | { type: "remove_rx_item"; section?: string; text?: string; last?: boolean }
  | { type: "edit_rx_item"; section?: string; text: string; next: string }
  | { type: "sign_print"; patientId: string }
  | { type: "open_page"; path: string; chamberId?: string }
  | { type: "switch_chamber"; chamberId: string }
  | { type: "open_rx"; patientId: string }
  | { type: "open_screen"; screenKey: string };

export type VoiceActResult = { ok: boolean; reply?: string };
export type VoicePadHint = { id: string; title: string };
export type VoiceContext = {
  chamberId?: string | null;
  patientId?: string | null;
  editor?: boolean;
  lists?: VoicePadHint[];
  forms?: VoicePadHint[];
};

export function toBase64(bytes: Uint8Array): string;
export function encodeWav(samples: Float32Array, rate: number): Uint8Array;
export function createSegmenter(
  rate: number,
  options?: { pauseMs?: number; maxMs?: number; floor?: number },
): { readonly speaking: boolean; reset(): void; finish(): Float32Array | null; push(frame: Float32Array): { level: number; done: Float32Array | null } };
export function mountVoiceAssistant(options: {
  api: (path: string, init?: RequestInit) => Promise<unknown>;
  mount?: Element | null;
  /** Only the icon on narrower screens. */
  compact?: boolean;
  context?: () => VoiceContext;
  act?: (action: VoiceClientAction) => Promise<VoiceActResult>;
  changed?: () => void;
}): { destroy(): void };
