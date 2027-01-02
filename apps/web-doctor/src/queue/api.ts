import { apiBase, getToken, mapQueueRow, request } from "../api/client";
import { clockSkew } from "./rules";
import { DEFAULT_THEME } from "./themes";
import type { BookedPatient, PublicPatient, QueueBoard, QueuePause, QueueSetup, ScreenData, SetupResult, SpokenName, VisitType, VoiceScript } from "./types";

type Raw = Record<string, unknown>;
const post = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body) });
const chamberQuery = (id: string) => `chamberId=${encodeURIComponent(id)}`;

export async function getBoard(chamberId: string): Promise<QueueBoard> {
  const b = await request<{ rows: Raw[]; booked: BookedPatient[]; setupVersion: string; serverTime?: string; pause?: QueuePause | null }>(`/queue/board?${chamberQuery(chamberId)}`);
  return { rows: b.rows.map(mapQueueRow), booked: b.booked, setupVersion: b.setupVersion, serverTime: b.serverTime, skew: clockSkew(b.serverTime), pause: b.pause ?? null };
}

export const callPatient = async (body: { chamberId: string; id?: string; visitType?: VisitType; currentId: string | null }) =>
  mapQueueRow(await request<Raw>("/queue/call", post(body)));

export const moveRow = (id: string, to: { beforeId?: string; afterId?: string; visitType?: VisitType }) =>
  request<Raw[]>(`/queue/${id}/move`, post(to));

export const patchRow = (id: string, body: { status?: string; visitType?: VisitType }) => request(`/queue/${id}`, post(body, "PATCH"));

export const addToQueue = async (chamberId: string, patientId: string, visitType?: VisitType) =>
  mapQueueRow(await request<Raw>("/queue", post({ chamberId, patientId, visitType })));

export const pauseQueue = (body: { chamberId: string; text: string; textBn?: string; minutes: number | null; speak: boolean }) =>
  request<QueuePause>("/queue/pause", post(body));
export const resumeQueue = (chamberId: string) => request<null>("/queue/resume", post({ chamberId }));

/** Fills fields an older API (or an old saved setup) leaves out, so pages never read undefined. */
export function withDefaults(c: Partial<QueueSetup>): QueueSetup {
  const full = c as QueueSetup;
  return {
    ...full,
    layout: c.layout ?? (c.slides?.length ? "slides" : "doctor-left"),
    brand: c.brand ?? "Clinical OS",
    sponsor: { logo: "", text: "", ...c.sponsor },
    doctor: { photo: "", name: "", degrees: "", specialty: "", info: "", ...c.doctor },
    theme: { ...DEFAULT_THEME, ...c.theme },
    slides: c.slides ?? [],
    videos: c.videos ?? [],
    video: { sound: true, volume: 40, ...c.video },
    voice: { ...full.voice, online: c.voice?.online ?? true, speaker: c.voice?.speaker ?? "female" },
  };
}
const fixSetup = <T extends { config: QueueSetup }>(r: T): T => ({ ...r, config: withDefaults(r.config) });

/** Saves today's list order; "q:<id>" a waiting serial, "a:<id>" a booked appointment (it has no chamber and gets a serial now). */
export const saveQueueOrder = (chamberId: string, items: string[]) => request<unknown>("/queue/order", post({ chamberId, items }));

export const getSetup = async (chamberId: string) => fixSetup(await request<SetupResult>(`/queue/setup?${chamberQuery(chamberId)}`));
export const saveSetup = async (chamberId: string, config: QueueSetup) =>
  fixSetup(await request<SetupResult>("/queue/setup", post({ chamberId, config }, "PUT")));
export const newScreenLink = async (chamberId: string) => fixSetup(await request<SetupResult>("/queue/setup/new-link", post({ chamberId })));

/** Where the screen reads an uploaded video from. The screen's key is the permission. */
export const videoUrl = (screenKey: string, file: string) => `${apiBase()}/queue-screen/${encodeURIComponent(screenKey)}/video/${encodeURIComponent(file)}`;

/** Uploads a video for the chamber's screen and returns its stored name. fetch cannot tell how far an upload is. */
export async function uploadVideo(chamberId: string, file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<string> {
  // Renews the login first when it has run out: a large file should not be sent twice.
  await request(`/queue/setup?${chamberQuery(chamberId)}`);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    const failed = () => reject(new Error("The upload stopped. Check the connection and try again."));
    x.open("POST", `${apiBase()}/queue/setup/${chamberId}/videos`);
    x.setRequestHeader("Authorization", `Bearer ${getToken()}`);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.floor((e.loaded / e.total) * 100));
    x.onerror = failed;
    x.onabort = failed;
    x.onload = () => {
      let body: { src?: string; message?: string | string[] } = {};
      try {
        body = JSON.parse(x.responseText);
      } catch {
        /* not from the API */
      }
      if (x.status < 300 && body.src) resolve(body.src);
      else reject(new Error(x.status === 413 ? "This video is too large" : [body.message].flat().filter(Boolean).join(", ") || "Could not upload the video"));
    };
    signal.addEventListener("abort", () => x.abort());
    const form = new FormData();
    form.append("file", file);
    x.send(form);
  });
}

/** The waiting-room screen's address for this app. */
export const screenUrl = (screenKey: string) => `${window.location.href.split("#")[0]}#/screen/${screenKey}`;

/** Opens the live waiting-room screen in a new tab. The tab opens at once so the browser does not block it. */
export async function openLiveScreen(chamberId: string, screenKey?: string) {
  const tab = window.open("", "_blank");
  try {
    const url = screenUrl(screenKey ?? (await getSetup(chamberId)).screenKey);
    if (!tab) return void window.open(url, "_blank", "noopener");
    tab.opener = null;
    tab.location.href = url;
  } catch (e) {
    tab?.close();
    throw e;
  }
}

/** A prepared announcement. Failing is expected now and then, so it stays out of the error log. */
export async function getScreenVoice(key: string, what: "call" | "pause" | "hello", signal: AbortSignal, part: string, call = ""): Promise<VoiceScript> {
  const res = await fetch(`${apiBase()}/queue-screen/${encodeURIComponent(key)}/voice?what=${what}&part=${part}&call=${encodeURIComponent(call)}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error("No voice");
  return (await res.json()) as VoiceScript;
}

export const testVoice = (body: { chamberId: string; config?: Pick<QueueSetup, "voice" | "lang" | "names">; now: PublicPatient; next?: PublicPatient; nameOnly?: boolean; part?: "first" | "rest" }, signal: AbortSignal) =>
  request<VoiceScript>("/queue/voice/test", { ...post(body), signal });
export const getSpokenName = (id: string, spell = "") => request<SpokenName>(`/queue/${id}/name${spell ? `?spell=${encodeURIComponent(spell)}` : ""}`);
export const saveSpokenName = (id: string, nameBn: string) => request<SpokenName>(`/queue/${id}/name`, post({ nameBn }, "PUT"));

export const getScreen = async (key: string): Promise<ScreenData> => {
  const d = await request<ScreenData>(`/queue-screen/${encodeURIComponent(key)}`);
  return { ...d, skew: clockSkew(d.serverTime) };
};
export const getScreenSetup = async (key: string) =>
  fixSetup(await request<{ chamberName: string; version: string; config: QueueSetup }>(`/queue-screen/${encodeURIComponent(key)}/setup`));
