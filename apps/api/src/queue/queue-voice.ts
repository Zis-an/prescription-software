/**
 * The waiting-room voice. Most computers have no Bangla voice, so the API
 * prepares each call as text in the right script and, when the online voice
 * is on, as audio from a natural Bangladeshi voice. Without audio the screen
 * reads the same text with its own voices.
 */

import { banglaName, banglaNumbers, englishName, isBangla } from "./bangla-names";
import type { QueueSetupConfig } from "./queue-rules";

export type Lang = "en" | "bn";
export type Speaker = "female" | "male";
export type Spoken = { serial: number; name: string; nameBn: string };
export type Line = { lang: Lang; text: string };
/** `audio` is base64 MP3, or null when the screen has to read `text` itself. `speed` is left for the player to apply. `later`: its audio comes with the next request. */
export type Clip = Line & { audio: string | null; speed: number; later?: boolean };
/** "first" waits only for the opening clip, so speaking starts sooner; "rest" brings the others. */
export type Part = "all" | "first" | "rest";
/** `play` lists the clips in order; a repeated call reuses its clip. */
export type VoiceScript = { clips: Clip[]; play: number[] };

export const GREETING = { en: "Sound is on.", bn: "শব্দ চালু আছে।" };

const langsOf = (lang: QueueSetupConfig["lang"]): Lang[] => (lang === "both" ? ["bn", "en"] : [lang]);

export function spokenName(p: Pick<Spoken, "name" | "nameBn">, lang: Lang): string {
  const bn = (p.nameBn || "").trim();
  const en = (p.name || "").trim();
  return lang === "bn" ? banglaName(bn || en) : englishName(en || bn);
}

/** Fills {serial} and {name}, the same way the screen does (web-doctor queue/rules.ts). */
export function callText(template: string, p: Spoken, lang: Lang): string {
  const name = spokenName(p, lang);
  const base = lang === "bn" ? banglaNumbers(template) : template;
  return base
    .replaceAll("{serial}", lang === "bn" ? banglaNumbers(String(p.serial)) : String(p.serial))
    .replaceAll("{name}", () => name)
    .replace(/,(\s*,)+/g, ",")
    .replace(/,\s*([.।!?])/g, "$1")
    .replace(/\s+([,.।!?])/g, "$1")
    .replace(/^[\s,]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function callLines(voice: QueueSetupConfig["voice"], lang: QueueSetupConfig["lang"], now: Spoken, next?: Spoken | null) {
  const lines: Line[] = [];
  const play: number[] = [];
  const add = (l: Lang, text: string) => lines.push({ lang: l, text }) - 1;
  const call = langsOf(lang).map((l) => add(l, callText(l === "bn" ? voice.textBn : voice.textEn, now, l)));
  for (let i = 0; i < voice.repeat; i++) play.push(...call);
  if (voice.tellNext && next) for (const l of langsOf(lang)) play.push(add(l, callText(l === "bn" ? voice.nextBn : voice.nextEn, next, l)));
  return { lines, play };
}

/** An announcement: Bangla text in Bangla, the rest in English. Own words are read in the language they are written in. */
export function textLines(lang: QueueSetupConfig["lang"], text: string, textBn = "") {
  const bn = (textBn || (isBangla(text) ? text : "")).trim();
  const en = isBangla(text) ? "" : text.trim();
  const lines: Line[] = [];
  if (bn && (lang !== "en" || !en)) lines.push({ lang: "bn", text: banglaNumbers(bn) });
  if (en && (lang !== "bn" || !bn)) lines.push({ lang: "en", text: en });
  return { lines, play: lines.map((_, i) => i) };
}

// Audio

type Voice = Pick<QueueSetupConfig["voice"], "online" | "speaker" | "rate">;

const VOICES: Record<Speaker, Record<Lang, string>> = {
  female: { bn: "bn-BD-NabanitaNeural", en: "en-IN-NeerjaNeural" },
  male: { bn: "bn-BD-PradeepNeural", en: "en-IN-PrabhatNeural" },
};
/** Other Bangla voices, for when the Bangladeshi ones are overloaded. */
const SPARE: Record<Speaker, string> = { female: "bn-IN-TanishaaNeural", male: "bn-IN-BashkarNeural" };

const TRY_MS = 7000;
/** How long a call waits for audio before the screen reads it itself. */
const LIVE_MS = 8000;
/** How long preparing a call ahead of time may take. */
const AHEAD_MS = 45_000;
const SPARE_KEEP_MS = 5 * 60_000;

export const xml = (t: string) =>
  t
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const percent = (rate: number) => {
  const p = Math.round((rate - 1) * 100);
  return `${p >= 0 ? "+" : ""}${p}%`;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Made = { audio: Buffer; speed: number };
type Kept = Made & { keep: number };
export type Engines = {
  edge: (voice: string, text: string, rate: number, ms: number) => Promise<Buffer>;
  google: (line: Line, ms: number) => Promise<Buffer>;
};

async function edge(voice: string, text: string, rate: number, ms: number): Promise<Buffer> {
  // Loaded on first use: a broken voice library must not keep the API from starting.
  const { MsEdgeTTS, OUTPUT_FORMAT } = require("msedge-tts") as typeof import("msedge-tts");
  const tts = new MsEdgeTTS({ connectionTimeoutMs: Math.min(ms, 4000), synthesisTimeoutMs: ms });
  let timer: NodeJS.Timeout | undefined;
  try {
    const work = (async () => {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const parts: Buffer[] = [];
      for await (const part of tts.toStream(xml(text), { rate: percent(rate) }).audioStream) parts.push(part as Buffer);
      return Buffer.concat(parts);
    })();
    work.catch(() => undefined);
    const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("timed out")), ms)));
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
    try {
      tts.close();
    } catch {
      /* already closed */
    }
  }
}

/** Pieces of at most `max` characters, cut at punctuation or between words. */
export function pieces(text: string, max = 180): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max);
    let at = Math.max(...["।", ".", "?", "!", ","].map((m) => head.lastIndexOf(m)));
    if (at < max / 3) at = head.lastIndexOf(" ");
    if (at <= 0) at = max - 1;
    out.push(rest.slice(0, at + 1).trim());
    rest = rest.slice(at + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

async function google(line: Line, ms: number): Promise<Buffer> {
  const signal = AbortSignal.timeout(ms);
  const tl = line.lang === "bn" ? "bn" : "en-IN";
  const parts = await Promise.all(
    pieces(line.text).map(async (q) => {
      const res = await fetch(`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${tl}&q=${encodeURIComponent(q)}`, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal,
      });
      if (!res.ok || !/audio/.test(res.headers.get("content-type") ?? "")) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    }),
  );
  return Buffer.concat(parts);
}

const mode = () => process.env.QUEUE_VOICE?.trim().toLowerCase() ?? "";
/** Whether this server makes audio. QUEUE_VOICE=off keeps every call on the device. */
export const voiceAvailable = () => mode() !== "off";

/** At most a few requests at once and per minute, so the service is never flooded. */
export class Throttle {
  private running = 0;
  private waiting: Array<() => void> = [];
  private recent: number[] = [];
  constructor(
    private readonly atOnce: number,
    private readonly perMinute: number,
  ) {}

  /** Null when this minute's share is used up. */
  async run<T>(job: () => Promise<T>): Promise<T | null> {
    const now = Date.now();
    this.recent = this.recent.filter((t) => now - t < 60_000);
    if (this.recent.length >= this.perMinute) return null;
    this.recent.push(now);
    if (this.running >= this.atOnce) await new Promise<void>((r) => this.waiting.push(r));
    else this.running++;
    try {
      return await job();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running--;
    }
  }
}

const refused = (e: unknown) => /\b(403|429)\b/.test(e instanceof Error ? e.message : "");

/** Makes and remembers audio. Never throws: null means the screen reads the text itself. */
export class VoiceMaker {
  private cache = new Map<string, Made & { until: number }>();
  private bytes = 0;
  private making = new Map<string, Promise<Made | null>>();
  private resting = new Map<string, number>();
  private fails = new Map<string, number>();
  private readonly throttle = new Throttle(6, 120);
  /** Preparing ahead has its own, narrower lane. */
  private readonly slow = new Throttle(2, 40);

  constructor(
    private readonly engines: Engines = { edge, google },
    private readonly pause = 700,
    private readonly hedge = 2000,
    private readonly maxBytes = 32 * 1024 * 1024,
  ) {}

  private rest(name: string, ms: number, e: unknown) {
    if (!this.tired(name)) console.warn(`queue voice: ${name} is resting (${e instanceof Error ? e.message.slice(0, 120) : "error"})`);
    this.resting.set(name, Date.now() + ms);
    this.fails.set(name, 0);
  }
  private tired(name: string) {
    return (this.resting.get(name) ?? 0) > Date.now();
  }

  private async tryEdge(voice: string, text: string, rate: number, tries: number, until: number, gate = this.throttle): Promise<Buffer | null> {
    let last: unknown;
    let tried = false;
    for (let i = 0; i < tries; i++) {
      const left = Math.min(TRY_MS, until - Date.now());
      if (left < 1500 || this.tired("edge") || this.tired(voice)) break;
      try {
        const audio = await gate.run(() => this.engines.edge(voice, text, rate, left));
        if (!audio) break;
        tried = true;
        if (audio.length < 500) throw new Error("no audio");
        this.fails.set(voice, 0);
        return audio;
      } catch (e) {
        last = e;
        tried = true;
        // Turned away: leave the service alone for a good while.
        if (refused(e)) {
          this.rest("edge", 10 * 60_000, e);
          return null;
        }
      }
      if (i + 1 < tries) await sleep(this.pause * (i + 1));
    }
    if (tried) {
      const n = (this.fails.get(voice) ?? 0) + 1;
      this.fails.set(voice, n);
      if (n >= 4) this.rest(voice, 60_000, last);
    }
    return null;
  }

  private async main(line: Line, v: Voice, tries: number, until: number, gate?: Throttle): Promise<Kept | null> {
    const audio = await this.tryEdge(VOICES[v.speaker][line.lang], line.text, v.rate, tries, until, gate);
    return audio ? { audio, speed: 1, keep: Infinity } : null;
  }

  private async backup(line: Line, v: Voice, until: number, useEdge: boolean): Promise<Kept | null> {
    if (useEdge && line.lang === "bn") {
      const spare = await this.tryEdge(SPARE[v.speaker], line.text, v.rate, 1, Math.min(until, Date.now() + 4000));
      if (spare) return { audio: spare, speed: 1, keep: SPARE_KEEP_MS };
    }
    if (this.tired("google")) return null;
    try {
      const audio = await this.throttle.run(() => this.engines.google(line, Math.max(2500, Math.min(4000, until - Date.now()))));
      if (!audio) return null;
      if (audio.length < 500) throw new Error("no audio");
      // This voice has one speed, close to "Normal".
      return { audio, speed: Math.round((v.rate / 0.9) * 100) / 100, keep: useEdge ? SPARE_KEEP_MS : Infinity };
    } catch (e) {
      this.rest("google", refused(e) ? 10 * 60_000 : 45_000, e);
      return null;
    }
  }

  /** The chosen voice first. The backup starts beside it when that is slow or fails, so a call is not held up. */
  private async live(key: string, line: Line, v: Voice): Promise<Kept | null> {
    const until = Date.now() + LIVE_MS;
    if (mode() === "google") return this.backup(line, v, until, false);
    const early = this.making.get(`ahead|${key}`);
    const main = (early ?? this.main(line, v, 2, until)).then((m) => {
      if (m) this.store(key, { ...m, keep: Infinity });
      return m ? { ...m, keep: Infinity } : null;
    });
    let timer: NodeJS.Timeout | undefined;
    const after = (ms: number) => new Promise<"slow">((r) => (timer = setTimeout(() => r("slow"), ms)));
    // Less patience with a voice that has been failing lately.
    const shaky = (this.fails.get(VOICES[v.speaker][line.lang]) ?? 0) > 0;
    try {
      const quick = await Promise.race([main, after(shaky ? this.hedge / 4 : this.hedge)]);
      if (quick && quick !== "slow") return quick;
      clearTimeout(timer);
      const backup = this.backup(line, v, until, true);
      if (quick === "slow") {
        const first = await Promise.race([main, after(shaky ? this.hedge : this.hedge * 1.5)]);
        if (first && first !== "slow") return first;
      }
      return (await backup) ?? (await main);
    } finally {
      clearTimeout(timer);
    }
  }

  private hit(key: string): Made | undefined {
    const h = this.cache.get(key);
    if (!h) return undefined;
    this.cache.delete(key);
    if (h.until < Date.now()) {
      this.bytes -= h.audio.length;
      return undefined;
    }
    this.cache.set(key, h);
    return h;
  }

  private store(key: string, made: Kept) {
    const old = this.cache.get(key);
    if (old?.until === Infinity) return;
    if (old) this.bytes -= old.audio.length;
    this.cache.delete(key);
    this.cache.set(key, { audio: made.audio, speed: made.speed, until: Date.now() + made.keep });
    this.bytes += made.audio.length;
    for (const [k, c] of this.cache) {
      if (this.bytes <= this.maxBytes) break;
      this.cache.delete(k);
      this.bytes -= c.audio.length;
    }
  }

  ready(line: Line, v: Voice): Made | undefined {
    return this.hit(`${v.speaker}|${v.rate}|${line.lang}|${line.text}`);
  }

  /** `ahead`: patient tries with the chosen voice only, for a call expected later. */
  async audio(line: Line, v: Voice, ahead = false): Promise<Made | null> {
    const key = `${v.speaker}|${v.rate}|${line.lang}|${line.text}`;
    const hit = this.hit(key);
    if (hit) return hit;
    const id = `${ahead ? "ahead" : "live"}|${key}`;
    const going = this.making.get(id) ?? (ahead ? this.making.get(`live|${key}`) : undefined);
    if (going) return going;
    const work = !ahead ? this.live(key, line, v) : mode() === "google" ? this.backup(line, v, Date.now() + LIVE_MS, false) : this.main(line, v, 5, Date.now() + AHEAD_MS, this.slow);
    const job = work
      .then((made) => {
        if (made) this.store(key, made);
        return made;
      })
      .catch(() => null)
      .finally(() => this.making.delete(id));
    this.making.set(id, job);
    return job;
  }
}

const maker = new VoiceMaker();

/** The lines with audio where it can be had. Never fails: a clip without audio is read by the screen. */
export async function voiceScript(script: { lines: Line[]; play: number[] }, voice: Voice, by: VoiceMaker = maker, part: Part = "all"): Promise<VoiceScript> {
  const on = voice.online && voiceAvailable();
  const opening = script.play[0];
  const clips = await Promise.all(
    script.lines.map(async (line, i): Promise<Clip> => {
      const none = { ...line, audio: null, speed: 1 };
      if (!on || !/[\p{L}\p{N}]/u.test(line.text)) return none;
      // Every clip starts now; the later ones are picked up by the next request.
      const job = by.audio(line, voice);
      if (part === "first" && i !== opening) {
        const ready = by.ready(line, voice);
        return ready ? { ...line, audio: ready.audio.toString("base64"), speed: ready.speed } : { ...none, later: true };
      }
      if (part === "rest" && i === opening) return none;
      const made = await job;
      return made ? { ...line, audio: made.audio.toString("base64"), speed: made.speed } : none;
    }),
  );
  return { clips, play: script.play };
}

/** Per chamber: when it may prepare again (Infinity while busy). */
const preparing = new Map<string, number>();

/** Prepares likely calls in the background, one at a time, so they play at once and survive a hiccup of the service. */
export function prepareVoice(group: string, lines: Line[], voice: Voice) {
  if (!voice.online || !voiceAvailable() || (preparing.get(group) ?? 0) > Date.now()) return;
  lines = lines.filter((l) => !maker.ready(l, voice));
  if (!lines.length) return;
  preparing.set(group, Infinity);
  void (async () => {
    let missed = 0;
    try {
      for (const line of lines) {
        if (await maker.audio(line, voice, true)) continue;
        if (++missed >= 2) break;
      }
    } finally {
      if (missed) preparing.set(group, Date.now() + 30_000);
      else preparing.delete(group);
    }
  })();
}
