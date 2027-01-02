import type { QueueRow } from "../api/types";

/** Mirrors apps/api/src/queue/queue-rules.ts. */
export type VisitType = "new" | "followup" | "report";

export const VISIT_TYPES: VisitType[] = ["new", "followup", "report"];

type ChamberFees = { feeBdt: number | null; feeFollowupBdt?: number | null; feeReportBdt?: number | null };

/** Mirrors feeFor in apps/api/src/queue/queue-rules.ts: an empty follow-up or report fee costs the same as new. */
export function chamberFee(c: ChamberFees | null | undefined, type?: VisitType): number | undefined {
  if (!c) return undefined;
  const own = type === "followup" ? c.feeFollowupBdt : type === "report" ? c.feeReportBdt : null;
  const fee = own ?? c.feeBdt;
  return fee != null && fee > 0 ? fee : undefined;
}
export type NameMode = "full" | "short" | "none";

export type QueueSlide = {
  id: string;
  /** Data URL, or "" for a text-only slide. */
  image: string;
  title: string;
  text: string;
  fit: "cover" | "contain";
  on: boolean;
};

/** Mirrors apps/api/src/queue/queue-rules.ts. */
export type ScreenLayout = "doctor-left" | "doctor-right" | "slides" | "queue";
export type ScreenTheme = { panel: string; accent: string; bg: string; ink: string };
export type ScreenDoctor = { photo: string; name: string; degrees: string; specialty: string; info: string };

export type QueueSetup = {
  layout: ScreenLayout;
  /** Top left of the screen; empty hides it. */
  brand: string;
  sponsor: { logo: string; text: string };
  doctor: ScreenDoctor;
  theme: ScreenTheme;
  lang: "en" | "bn" | "both";
  names: NameMode;
  heading: string;
  notice: string;
  nextCount: number;
  slideSeconds: number;
  slides: QueueSlide[];
  /** Played one after another without end under the doctor's name (doctor layouts). */
  videos: ScreenVideo[];
  /** Sound of the videos; calls always mute them. */
  video: { sound: boolean; volume: number };
  voice: {
    on: boolean;
    /** A natural voice made online. Off: only this computer's own voices. */
    online: boolean;
    speaker: "female" | "male";
    chime: boolean;
    repeat: number;
    rate: number;
    textEn: string;
    textBn: string;
    tellNext: boolean;
    nextEn: string;
    nextBn: string;
  };
  autoCall: boolean;
};

export const MAX_SLIDES = 12;
export const MAX_VIDEOS = 30;

/** A video on the doctor's side: an uploaded file (`src` = its stored name) or one on YouTube (`src` = its id). */
export type ScreenVideo = { id: string; kind: "file" | "youtube"; src: string; title: string; on: boolean };

/** `onlineVoice` is false when the server makes no audio. */
export type SetupResult = { screenKey: string; config: QueueSetup; version: string; onlineVoice?: boolean };

/** `audio` is base64 MP3; without it this computer reads `text`. */
export type VoiceClip = { lang: "en" | "bn"; text: string; audio: string | null; speed: number; later?: boolean };
export type VoiceScript = { clips: VoiceClip[]; play: number[] };
export type SpokenName = { name: string; nameBn: string; suggested: string };

export type BookedPatient = {
  id: string;
  /** "HH:MM", when the appointment has one. */
  time: string | null;
  visitType: VisitType;
  patient: { id: string; name: string; nameBn?: string | null; phone?: string | null; ageYears?: number | null; birthDate?: string | null; birthPrecision?: string | null; sex?: string | null };
};

/** An announcement pausing visits; `until` null = until the doctor resumes. */
export type QueuePause = { text: string; textBn: string; startedAt: string; until: string | null; speak: boolean };

export type QueueBoard = { rows: QueueRow[]; booked: BookedPatient[]; setupVersion: string; serverTime?: string; /** Server clock less this device's, in ms. */ skew?: number; pause: QueuePause | null };

/** A patient as the waiting room sees or hears them. */
export type PublicPatient = { serial: number; name: string; nameBn: string };

export type ScreenData = {
  version: string;
  serverTime?: string;
  /** Server clock less this device's, in ms. */
  skew?: number;
  now: (PublicPatient & { call: string; calledAt?: string | null }) | null;
  next: PublicPatient[];
  waiting: number;
  pause?: QueuePause | null;
};
