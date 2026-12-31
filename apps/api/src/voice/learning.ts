/**
 * What the assistant learns from one user's own words. Only the shape of a sentence is kept:
 * names, numbers and medicine details are taken out. Doses and clinical rules are never learned.
 */
import { fold, likeness, numbersIn, words } from "./bangla";

export const NAME = "রোগীনাম";
export const NUMBER = "সংখ্যা";
export const THING = "জিনিস";

/** Weight at which a remembered phrase is followed without asking the model. */
export const TRUSTED = 2;
export const GAIN = { confirmed: 2, corrected: 3, accepted: 1, retried: 1, rejected: -3 } as const;
const HALF_LIFE_DAYS = 90;

const ENDINGS = ["", "কে", "র", "ের", "য়ের", "রে"];

/** "রহিমের কাছ থেকে পাঁচশো টাকা নিয়েছি" → "রোগীনাম কাছ থেকে সংখ্যা টাকা নিয়েছি". */
export function shapeOf(text: string, hide: { names?: string[]; things?: string[] } = {}): string {
  const ws = words(text);
  const out: (string | null)[] = [...ws];
  for (const x of numbersIn(text)) for (let i = x.at; i < x.end; i++) out[i] = i === x.at ? NUMBER : null;
  const mark = (list: string[] | undefined, tag: string) => {
    for (const part of (list ?? []).flatMap((s) => words(s))) {
      const p = fold(part);
      ws.forEach((w, i) => {
        const f = fold(w);
        if (ENDINGS.some((e) => f === p + fold(e)) || (p.length >= 4 && f.startsWith(p))) out[i] = tag;
      });
    }
  };
  mark(hide.names, NAME);
  mark(hide.things, THING);
  return out
    .filter((w): w is string => !!w)
    .map((w) => (/\d|[০-৯]/.test(w) ? NUMBER : w))
    .filter((w, i, a) => w !== a[i - 1])
    .join(" ")
    .slice(0, 200);
}

/** A shape is worth keeping when enough of the user's own wording is left. */
export function learnable(shape: string): boolean {
  const own = shape.split(" ").filter((w) => w && ![NAME, NUMBER, THING].includes(w));
  return own.length >= 2 && shape.length <= 160;
}

export function shapeScore(a: string, b: string): number {
  const x = fold(a), y = fold(b);
  if (x === y) return 1;
  const wa = new Set(x.split(" ")), wb = new Set(y.split(" "));
  const common = [...wa].filter((w) => wb.has(w)).length;
  const overlap = common / Math.max(wa.size, wb.size);
  return Math.max(likeness(x, y), overlap * 0.95);
}

export type Learned = { key: string; value: string; weight: number; usedAt: Date | string };

export function strength(l: Learned, now = Date.now()): number {
  const days = Math.max(0, (now - new Date(l.usedAt).getTime()) / 86_400_000);
  return l.weight * Math.pow(0.5, days / HALF_LIFE_DAYS);
}

/**
 * Before the model runs, the names in a new sentence are unknown. A remembered shape with a
 * name gap fits when the words around the gap are the same.
 */
export function fits(shape: string, text: string): { score: number; gap: string } {
  const plain = shapeOf(text);
  const parts = shape.split(" ");
  const at = parts.indexOf(NAME);
  if (at < 0 || parts.lastIndexOf(NAME) !== at) return { score: at < 0 ? shapeScore(shape, plain) : 0, gap: "" };
  const ws = plain.split(" ");
  const tail = parts.length - at - 1;
  const n = ws.length - at - tail;
  if (n < 1 || n > 3 || at + tail < 2) return { score: 0, gap: "" };
  const same = (a: string[], b: string[]) => a.every((w, i) => fold(w) === fold(b[i] ?? ""));
  if (!same(parts.slice(0, at), ws.slice(0, at)) || !same(parts.slice(at + 1), ws.slice(at + n))) return { score: 0, gap: "" };
  return { score: 1, gap: ws.slice(at, at + n).join(" ") };
}

export function recall(text: string, memory: Learned[], allowed: (code: string) => boolean, now = Date.now()) {
  const scored = memory
    .filter((m) => allowed(m.value))
    .map((m) => ({ m, s: strength(m, now), ...fits(m.key, text) }))
    .filter((x) => x.s > 0.3 && x.score >= 0.55)
    .sort((a, b) => b.score - a.score || b.s - a.s);
  const top = scored[0];
  const rival = top && scored.find((x) => x.m.value !== top.m.value && x.score >= top.score - 0.05);
  const sure = top && !rival && top.score >= 0.92 && top.s >= TRUSTED - 0.25 ? top : null;
  return {
    sure: sure ? { code: sure.m.value, gap: sure.gap, key: sure.m.key } : null,
    hints: scored.filter((x) => x.s >= 1).slice(0, 3).map((x) => ({ phrase: x.m.key.replace(NAME, "[নাম]"), code: x.m.value })),
  };
}

const REMEMBER = /^(?:(?:এটা|একটা কথা|কথাটা)\s+)?মনে\s*(?:রাখো|রাখ|রেখো|রাখবে|রাখবেন|রাখুন|রাখিও|রাখিস)(?:\s+(?:যে|তো))?\s+(.{4,})$/;
const RECALL = /(কী|কি)\s*(কী|কি)?\s*মনে\s*(রেখেছ|রাখতে বলে)|মনে\s*রাখা\s*(কথা|নোট)|নোটগুলো|নোট গুলো/;

/** "মনে রাখো, ..." → the thing to remember. */
export function noteIn(text: string): string | null {
  const t = words(text).join(" ");
  return RECALL.test(t) ? null : (REMEMBER.exec(t)?.[1]?.slice(0, 200) ?? null);
}
export const asksNotes = (text: string) => RECALL.test(words(text).join(" "));
