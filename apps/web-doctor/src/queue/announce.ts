import { useSyncExternalStore } from "react";
import { announcement } from "./rules";
import type { PublicPatient, QueueSetup, VoiceClip, VoiceScript } from "./types";

/**
 * Speaks calls. The API prepares each call with the name in Bangla letters
 * and audio from a natural voice. When that is not to be had, the voices of
 * this browser or computer read the same text; without a Bangla voice here,
 * English is spoken instead.
 */

type Lang = "en" | "bn";
type Voice = QueueSetup["voice"];
/** Asks the API for the prepared call. */
export type VoiceSource = (signal: AbortSignal, part: "first" | "rest") => Promise<VoiceScript>;
/** Which voice read it: the natural one, this computer's, or none. "stopped" when it was cut off. */
export type Spoken = "natural" | "device" | "none" | "stopped";

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);

let loading: Promise<SpeechSynthesisVoice[]> | null = null;

/** Chrome fills the voice list a moment after the page opens. */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const s = synth();
  if (!s) return Promise.resolve([]);
  if (s.getVoices().length) return Promise.resolve(s.getVoices());
  loading ??= new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(t);
      s.removeEventListener("voiceschanged", done);
      loading = null;
      resolve(s.getVoices());
    };
    const t = window.setTimeout(done, 1500);
    s.addEventListener("voiceschanged", done);
  });
  return loading;
}

function pickVoice(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | undefined {
  const want = lang === "bn" ? ["bn-bd", "bn-in", "bn"] : ["en-in", "en-gb", "en-us", "en"];
  const code = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  for (const w of want) {
    const hits = voices.filter((v) => code(v).startsWith(w));
    if (hits.length) return hits.find((v) => /natural|google|premium|enhanced/i.test(v.name)) ?? hits.find((v) => v.default) ?? hits[0];
  }
  return undefined;
}

export const hasBanglaVoice = async () => !!pickVoice(await loadVoices(), "bn");

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Two soft notes, so people look up before the number is read. */
async function chime() {
  const Ctx = window.AudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  try {
    if (ctx.state === "suspended") await Promise.race([ctx.resume(), wait(300)]);
    if (ctx.state !== "running") return;
    [659.25, 523.25].forEach((hz, i) => {
      const at = ctx.currentTime + i * 0.38;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.35, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.95);
    });
    await wait(1200);
  } finally {
    void ctx.close();
  }
}

// Chrome drops an utterance that nothing refers to, and the call stops half way.
let speaking: SpeechSynthesisUtterance | null = null;
/** One player for every clip: once a press has unlocked it, later calls may play. */
let player: HTMLAudioElement | null = null;
let turn = 0;
let stopNow: AbortController | null = null;

/** Whether something is being read aloud, chime included, so other sound can go quiet. */
let talking = false;
const listeners = new Set<() => void>();
function setTalking(on: boolean) {
  if (talking === on) return;
  talking = on;
  listeners.forEach((l) => l());
}
export const useTalking = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => talking,
  );

/** A moment of silence, played during the press that turns sound on. */
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

export function unlockSound() {
  player ??= new Audio();
  if (talking) return;
  player.src = SILENCE;
  void player.play().catch(() => undefined);
}

export function stopAnnouncing() {
  turn += 1;
  stopNow?.abort();
  stopNow = null;
  // Only our own line: the Helper may be speaking.
  if (speaking) synth()?.cancel();
  speaking = null;
  player?.pause();
  setTalking(false);
}

function blobUrl(b64: string) {
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
}

/** Plays one clip to its end. False when it could not be played. */
function playClip(url: string, speed: number, signal: AbortSignal): Promise<boolean> {
  const a = (player ??= new Audio());
  return new Promise((resolve) => {
    const end = (ok: boolean) => {
      window.clearTimeout(t);
      a.onended = a.onerror = null;
      signal.removeEventListener("abort", stop);
      if (!ok) a.pause();
      resolve(ok);
    };
    const stop = () => end(true);
    const t = window.setTimeout(() => end(false), 60_000);
    signal.addEventListener("abort", stop);
    a.onended = () => end(true);
    a.onerror = () => end(false);
    a.src = url;
    a.defaultPlaybackRate = a.playbackRate = speed || 1;
    a.play().catch(() => end(signal.aborted));
  });
}

/** Reads one line with this computer's voice. Asks the browser whether it is done: its end events get lost at times. */
function sayLine(s: SpeechSynthesis, text: string, lang: Lang, v: SpeechSynthesisVoice | undefined, rate: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (v) u.voice = v;
    u.lang = v?.lang ?? (lang === "bn" ? "bn-BD" : "en-US");
    u.rate = rate;
    const until = Date.now() + 60_000;
    let heard = Date.now() + 1000;
    const end = () => {
      window.clearInterval(t);
      signal.removeEventListener("abort", end);
      if (speaking === u) speaking = null;
      resolve();
    };
    const t = window.setInterval(() => {
      if (s.speaking || s.pending) heard = Math.max(heard, Date.now());
      if (Date.now() - heard > 500 || Date.now() > until) end();
    }, 200);
    signal.addEventListener("abort", end);
    u.onend = u.onerror = end;
    speaking = u;
    s.speak(u);
  });
}

const FETCH_MS = 14_000;

async function fetchScript(source: VoiceSource | undefined, signal: AbortSignal, part: "first" | "rest" = "first"): Promise<VoiceScript | null> {
  if (!source) return null;
  const c = new AbortController();
  const stop = () => c.abort();
  signal.addEventListener("abort", stop);
  const t = window.setTimeout(stop, FETCH_MS);
  try {
    const s = await source(c.signal, part);
    return s && Array.isArray(s.clips) && Array.isArray(s.play) ? s : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(t);
    signal.removeEventListener("abort", stop);
  }
}

const plain = (lines: Array<{ text: string; lang: Lang }>): VoiceScript => ({
  clips: lines.map((l) => ({ ...l, audio: null, speed: 1 })),
  play: lines.map((_, i) => i),
});

/**
 * Reads a prepared script. `fallback` builds the lines here when the API gave
 * none; `english` stands in when only Bangla was asked for and nothing here can read it.
 */
async function run(voice: Voice, source: VoiceSource | undefined, fallback: () => VoiceScript, english: () => VoiceScript | null): Promise<Spoken> {
  stopAnnouncing();
  const mine = turn;
  const ctl = (stopNow = new AbortController());
  const { signal } = ctl;
  setTalking(true);
  const urls = new Map<number, string>();
  let used: Spoken = "none";
  try {
    // The voice is fetched while the chime sounds.
    // Speaking starts with the first clip; the others arrive meanwhile.
    let rest: Promise<VoiceScript | null> | null = null;
    const opening = fetchScript(source, signal).then((got) => {
      if (got?.clips.some((c) => c.later)) rest = fetchScript(source, signal, "rest");
      return got;
    });
    const [got] = await Promise.all([opening, voice.chime ? chime().catch(() => undefined) : undefined]);
    if (mine !== turn) return "stopped";
    let script = got ?? fallback();
    if (!script.play.length) return "none";
    const arrive = async () => {
      const more = await rest;
      rest = null;
      script = {
        ...script,
        clips: script.clips.map((c, i) => {
          if (!c.later) return c;
          const m = more?.clips[i];
          return m && m.text === c.text ? m : { ...c, later: false };
        }),
      };
    };

    const s = synth();
    let voices: SpeechSynthesisVoice[] | null = null;
    const device = async () => (voices ??= await loadVoices());
    const canRead = async (c: VoiceClip) => !!c.audio || (!!s && (c.lang === "en" || !!pickVoice(await device(), "bn")));

    if (rest && !(await canRead(script.clips[script.play[0]]))) await arrive();
    const readable = await Promise.all(script.clips.map(async (c) => !!c.later || canRead(c)));
    if (mine !== turn) return "stopped";
    if (!script.play.some((i) => readable[i])) {
      const alt = s ? english() : null;
      if (!alt) return "none";
      script = alt;
      readable.splice(0, readable.length, ...alt.clips.map(() => true));
    }

    for (const [n, i] of script.play.entries()) {
      if (script.clips[i]?.later) await arrive();
      const c = script.clips[i];
      if (mine !== turn) return "stopped";
      if (!c || !readable[i]) continue;
      if (n > 0) await wait(250);
      if (mine !== turn) return "stopped";
      if (c.audio) {
        if (!urls.has(i)) urls.set(i, blobUrl(c.audio));
        if (await playClip(urls.get(i)!, c.speed, signal)) {
          if (used === "none") used = "natural";
          continue;
        }
        if (mine !== turn) return "stopped";
      }
      const v = pickVoice(await device(), c.lang);
      if (mine !== turn) return "stopped";
      if (!s || (c.lang === "bn" && !v)) continue;
      used = "device";
      await sayLine(s, c.text, c.lang, v, voice.rate, signal);
    }
    return mine === turn ? used : "stopped";
  } catch {
    return used;
  } finally {
    urls.forEach((u) => URL.revokeObjectURL(u));
    if (mine === turn) {
      stopNow = null;
      setTalking(false);
    }
  }
}

function localCall(voice: Voice, langs: Lang[], now: PublicPatient, next?: PublicPatient | null): VoiceScript {
  const clips: VoiceClip[] = [];
  const play: number[] = [];
  const add = (lang: Lang, template: string, p: PublicPatient) => clips.push({ lang, text: announcement(template, p, lang), audio: null, speed: 1 }) - 1;
  const call = langs.map((l) => add(l, l === "bn" ? voice.textBn : voice.textEn, now));
  for (let i = 0; i < voice.repeat; i += 1) play.push(...call);
  if (voice.tellNext && next) for (const l of langs) play.push(add(l, l === "bn" ? voice.nextBn : voice.nextEn, next));
  return { clips, play };
}

/** Announces a call. A newer call replaces one still being read. */
export function announce(voice: Voice, lang: QueueSetup["lang"], now: PublicPatient, next?: PublicPatient | null, source?: VoiceSource) {
  const langs: Lang[] = lang === "both" ? ["bn", "en"] : [lang];
  return run(
    voice,
    source,
    () => localCall(voice, langs, now, next),
    () => (lang === "bn" ? localCall(voice, ["en"], now, next) : null),
  );
}

/** Reads an announcement (not a call) in the screen's languages: Bangla text in Bangla, the rest in English. */
export function announceText(voice: Voice, lang: QueueSetup["lang"], text: string, textBn = "", source?: VoiceSource) {
  const isBangla = (t: string) => /[\u0980-\u09ff]/.test(t);
  const b = textBn || (isBangla(text) ? text : "");
  const e = text && !isBangla(text) ? text : "";
  const en = e ? plain([{ text: e, lang: "en" }]) : null;
  return run(
    voice,
    source,
    () => {
      const lines: Array<{ text: string; lang: Lang }> = [];
      if (b && (lang !== "en" || !e)) lines.push({ text: b, lang: "bn" });
      if (e && (lang !== "bn" || !b)) lines.push({ text: e, lang: "en" });
      return plain(lines);
    },
    () => en,
  );
}

/** Reads one name in Bangla, to check how it sounds. */
export function sayName(voice: Voice, name: string, source: VoiceSource) {
  return run({ ...voice, chime: false }, source, () => plain([{ text: name, lang: "bn" }]), () => null);
}
