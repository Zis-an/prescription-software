/** Reading and writing the Bangla the voice assistant hears and says. Pure rules, tested without a database. */
import { banglaName, banglaNumber, isBangla, knownWord, romanize, spellingKey } from "../queue/bangla-names";
import { SPEECH_WORDS } from "./speech-words";

const nfc = (s: string) => s.normalize("NFC");
export const toAscii = (s: string) => String(s ?? "").replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6));
export const bn = (v: string | number) => String(v).replace(/[0-9]/g, (c) => String.fromCharCode(0x09e6 + Number(c)));

export function norm(s: string): string {
  return nfc(String(s ?? ""))
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();
}
export const words = (s: string) => norm(s).split(" ").filter(Boolean);

/** One spelling for words that sound alike: কী/কি, শ/স, ণ/ন. */
export function fold(w: string): string {
  return nfc(w)
    .replace(/ঁ/g, "")
    .replace(/ী/g, "ি")
    .replace(/ূ/g, "ু")
    .replace(/ঈ/g, "ই")
    .replace(/ঊ/g, "উ")
    .replace(/[শষ]/g, "স")
    .replace(/ণ/g, "ন")
    .replace(/য(?!\u09bc)/g, "জ")
    .replace(/ৎ/g, "ত");
}
const set = (s: string) => new Set(s.split(" ").map(fold));

export function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
export const likeness = (a: string, b: string) => (a || b ? 1 - distance(a, b) / Math.max(a.length, b.length) : 1);

// ---- numbers ----
const NUM = new Map<string, number>();
for (let i = 0; i < 100; i++) NUM.set(fold(banglaNumber(i)), i);
for (const [w, n] of Object.entries({
  দু: 2, দুটো: 2, ছ: 6, এগার: 11, বার: 12, তের: 13, চোদ্দ: 14, পনের: 15, ষোল: 16, সতের: 17, আঠার: 18, কুড়ি: 20, তিরিশ: 30, পঁয়তাল্লিশ: 45,
})) NUM.set(fold(w), n);

const SUFFIX = /(টাকা|টার|টায়|টা|টির|টি|জনের|জন|বারের|বার|তম|ের|তে|র|ে)$/;
function small(w: string): number | null {
  const a = toAscii(w);
  if (/^\d+$/.test(a)) return Number(a);
  const d = /^(\d+)[\u0980-\u09ff]+$/.exec(a);
  if (d) return Number(d[1]);
  const f = fold(w);
  if (f === "বার") return null; // "times", far more often than twelve
  if (NUM.has(f)) return NUM.get(f)!;
  const cut = f.replace(SUFFIX, "");
  return cut !== f && cut && NUM.has(cut) ? NUM.get(cut)! : null;
}

/** Numbers in a sentence, in order, with where they stand: "একশো বিশ বাই আশি" → 120, 80. */
export function numbersIn(text: string): { n: number; at: number; end: number }[] {
  const ws = words(toAscii(text).replace(/(\d),(\d)/g, "$1$2"));
  const out: { n: number; at: number; end: number }[] = [];
  let i = 0;
  while (i < ws.length) {
    let total = 0, cur = 0, j = i, any = false, open = true;
    while (j < ws.length && open) {
      const f = fold(ws[j]);
      const h = /^(.+?)(শো|শ|সো|সত)(.*)$/.exec(f);
      const hundreds = h && NUM.has(h[1]) && NUM.get(h[1])! < 10 && (!h[3] || /^(টা|টি|র|তে|ের)$/.test(h[3])) ? NUM.get(h[1])! : 0;
      if (hundreds && cur === 0) {
        cur = hundreds * 100;
        if (h![3]) open = false;
      } else if (/^(হাজার|লাখ|লক্ষ)/.test(f) && (any || j === i)) {
        total += (cur || 1) * (f.startsWith("হাজার") ? 1000 : 100000);
        cur = 0;
      } else if (/^(শো|শত)$/.test(f) && cur > 0 && cur < 10) cur *= 100;
      else {
        const n = small(ws[j]);
        if (n === null || (any && (cur % 100 !== 0 || n >= 100 || /^\d/.test(ws[j])))) break;
        cur += n;
        if (!NUM.has(f) && !/^\d+$/.test(f)) open = false;
      }
      any = true;
      j++;
    }
    if (any) {
      out.push({ n: total + cur, at: i, end: j });
      i = j;
    } else i++;
  }
  return out;
}

export function intOf(v: unknown, min: number, max: number): number | null {
  const s = toAscii(String(v ?? "")).replace(/,/g, "").trim();
  if (!s) return null;
  const m = /^\d+(\.0+)?$/.exec(s);
  const n = m ? Math.round(Number(s)) : (numbersIn(s)[0]?.n ?? NaN);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

export function bpOf(v: unknown): string | null {
  const ns = numbersIn(String(v ?? "")).map((x) => x.n);
  if (ns.length < 2) return null;
  const [hi, lo] = ns;
  return hi >= 60 && hi <= 280 && lo >= 30 && lo <= 180 && hi > lo ? `${hi}/${lo}` : null;
}

export function phoneOf(v: unknown): string | null {
  let d = toAscii(String(v ?? "")).replace(/\D/g, "");
  if (!d) {
    const ns = numbersIn(String(v ?? ""));
    if (ns.length >= 6 && ns.every((x) => x.n < 10)) d = ns.map((x) => x.n).join("");
  }
  if (d.startsWith("8801")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("1")) d = "0" + d;
  return /^01[3-9]\d{8}$/.test(d) ? d : null;
}

// ---- yes / no ----
const YES = set("হ্যাঁ হ্যা হাঁ হা হুম হ্যাঁজি জি জ্বি জ্বী জী ইয়েস ইয়েছ yes ok ওকে আচ্ছা অবশ্যই নিশ্চয়ই করো করেন করুন দাও দিন রাখো নাও ঠিক ঠিকআছে");
const NO = set("না নাহ নো no বাতিল থাক থাকবে লাগবেনা ক্যান্সেল ক্যানসেল বাদ থামো ভুল");
const FILLER = set("আছে করে করো দাও দিন দেন তাই এটা ওটা তো ভাই হবে নেই নাই দরকার লাগবে যাও এখন প্লিজ");

/** "yes", "no", or null when the answer is something else. */
export function yesNo(text: string): "yes" | "no" | null {
  const ws = words(text).map(fold);
  if (!ws.length || ws.length > 5) return null;
  const neg = ws.some((w) => NO.has(w) || ["করোনা", "হবেনা", "নেই", "নাই"].includes(w));
  const known = ws.every((w) => YES.has(w) || NO.has(w) || FILLER.has(w) || w === "করোনা" || w === "হবেনা");
  if (!known) return null;
  if (neg) return "no";
  return ws.some((w) => YES.has(w)) ? "yes" : null;
}

export const isCancel = (text: string) => /^(বাতিল|বাতিল করো|থাক|বাদ দাও|থামো|ক্যান্সেল|দরকার নেই|লাগবে না|থাক লাগবে না)$/.test(norm(text));

const ORDINAL = ["প্রথম", "দ্বিতীয়", "তৃতীয়", "চতুর্থ", "পঞ্চম"].map(fold);
/** Which of `count` choices was said, from 0. */
export function choiceOf(text: string, count: number): number | null {
  const ws = words(text).map(fold);
  const o = ORDINAL.findIndex((x) => ws.some((w) => w.startsWith(x)));
  if (o >= 0 && o < count) return o;
  if (ws.some((w) => w.startsWith(fold("শেষ")))) return count - 1;
  const n = numbersIn(text)[0]?.n;
  return n && n >= 1 && n <= count ? n - 1 : null;
}

// ---- dates ----
const DAY = 86_400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
function addMonths(day: string, n: number) {
  const d = new Date(day);
  const date = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(date, last));
  return d.toISOString().slice(0, 10);
}
const WEEKDAYS = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];
const WEEK_ALT: [string, number][] = [["রবিবার", 0], ["সোমবার", 1], ["মঙ্গলবার", 2], ["বুধবার", 3], ["বৃহস্পতিবার", 4], ["বিহস্পতিবার", 4], ["বিষ্যুদবার", 4], ["শুক্রবার", 5], ["শনিবার", 6]];
const MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const unitOf = (w = "") => (/^দিন/.test(w) ? "d" : /^সপ্তাহ|^সপ্তা|^হপ্তা/.test(w) ? "w" : /^মাস/.test(w) ? "m" : null);

/** The day a sentence names, when it is said plainly. Null leaves it to the model. */
export function dateIn(text: string, today: string): string | null {
  const ws = words(text);
  const t = ` ${ws.join(" ")} `;
  for (const x of numbersIn(text)) {
    const u = unitOf(ws[x.end]);
    if (u && /^পর|^পরে|^বাদে/.test(ws[x.end + 1] ?? "") && x.n > 0 && x.n <= 365) {
      return u === "m" ? addMonths(today, Math.min(x.n, 24)) : addDays(today, x.n * (u === "w" ? 7 : 1));
    }
    const month = MONTHS.findIndex((m) => (ws[x.end] ?? "").startsWith(nfc(m)) && (m !== "মে" || /^মে(র|তে)?$/.test(ws[x.end])));
    if (x.n >= 1 && x.n <= 31 && (month >= 0 || /^তারিখ/.test(ws[x.end] ?? ""))) {
      const [y, m] = today.split("-").map(Number);
      const make = (yy: number, mm: number) => {
        const d = new Date(Date.UTC(yy, mm, x.n));
        return d.getUTCDate() === x.n ? d.toISOString().slice(0, 10) : null;
      };
      const first = make(y, month >= 0 ? month : m - 1);
      if (first && first >= today) return first;
      return month >= 0 ? make(y + 1, month) : make(y, m);
    }
  }
  if (/ (পরশু|পরশুর|পরশুদিন|পরশুদিনের) /.test(t)) return addDays(today, 2);
  if (/ গতকাল/.test(t)) return addDays(today, -1);
  if (/ (কাল|কালকে|কালকের|আগামীকাল|আগামিকাল|আগামীকালের|আগামিকালের|আগামীকালকে) /.test(t)) return addDays(today, 1);
  for (const [w, d] of WEEK_ALT) {
    if (ws.some((x) => fold(x).startsWith(fold(w)))) {
      const diff = (d - new Date(today).getUTCDay() + 7) % 7;
      return addDays(today, diff || 7);
    }
  }
  if (/ (আজ|আজকে|আজকের|আজকার) /.test(t)) return today;
  return null;
}

export function periodIn(text: string): "day" | "week" | "month" | "year" | null {
  const t = norm(text);
  if (/বছর|বার্ষিক/.test(t)) return "year";
  if (/মাস/.test(t)) return "month";
  if (/সপ্তাহ|হপ্তা|উইক/.test(t)) return "week";
  if (/আজ|সারাদিন/.test(t)) return "day";
  return null;
}
export const PERIOD_BN: Record<string, string> = { day: "আজ", week: "এই সপ্তাহে", month: "এই মাসে", year: "এই বছরে" };

export function dayBn(day: string, today: string): string {
  const d = daysBetween(today, day);
  if (d === 0) return "আজ";
  if (d === 1) return "আগামীকাল";
  if (d === -1) return "গতকাল";
  return dateBn(day, today);
}
export function dateBn(day: string, today: string): string {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return `${bn(d)} ${MONTHS[m - 1]}${String(y) === today.slice(0, 4) ? "" : ` ${bn(y)}`}`;
}
export const weekdayBn = (day: string) => WEEKDAYS[new Date(day).getUTCDay()];

export function timeBn(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const part = h < 4 ? "রাত" : h < 6 ? "ভোর" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
  const h12 = h % 12 || 12;
  if (m === 30) return `${part} ${h12 === 1 ? "দেড়টায়" : h12 === 2 ? "আড়াইটায়" : `সাড়ে ${bn(h12)}টায়`}`;
  return m ? `${part} ${bn(h12)}টা ${bn(m)} মিনিটে` : `${part} ${bn(h12)}টায়`;
}

// ---- names ----
const HONORIFIC = set("সাহেব সাহেবকে সাহেবের স্যার ম্যাডাম ভাই ভাইকে আপা আপাকে আপু খালা চাচা চাচাকে জনাব মিস্টার মিসেস বাবু রোগী রোগীর পেশেন্ট");
const PRONOUN = set("ও ওর ওকে ওনার উনার উনি ওনি তিনি তার তাকে তাঁর তাঁকে এ এর একে ইনি এনার ওনাকে উনাকে এই রোগী রোগীটা রোগীটার পেশেন্ট পেশেন্টের উনার আমার কেউ none null unknown");
const TITLE = new Set(["md", "mohammad", "muhammad", "mohammed", "mst", "most", "mosammat", "mrs", "mr", "ms", "dr", "sk", "miss", "baby"]);

/** The name in what the model gave, or "" when it was only "him" or "this patient". */
export function cleanName(v: unknown): string {
  const ws = words(String(v ?? "")).filter((w) => !HONORIFIC.has(fold(w)) && !/^[0-9০-৯]+$/.test(w));
  if (!ws.length || ws.every((w) => PRONOUN.has(fold(w)))) return "";
  return ws.join(" ").slice(0, 80);
}

/** রহিমের → রহিম, সালমার → সালমা. Both readings are tried. */
function stems(w: string): string[] {
  const out = [w];
  for (const s of ["কে", "য়ের", "ের", "র", "রে"]) if (w.endsWith(s) && w.length - s.length >= 2) out.push(w.slice(0, -s.length));
  return out;
}

const latin = (w: string) => (isBangla(w) ? romanize(w) : w.toLowerCase().replace(/[^a-z]/g, ""));
/** Consonants only, so Aktar/Akter and Hossain/Hosen meet. */
const bones = (k: string) => (k[0] ?? "") + k.slice(1).replace(/[aeiouyhw]/g, "");
const keyOf = (w: string) => spellingKey(latin(w)).replace(/w/g, "o").replace(/(.)\1+/g, "$1");

const keyCache = new Map<string, string>();
function cachedKey(w: string) {
  let k = keyCache.get(w);
  if (k === undefined) {
    if (keyCache.size > 50_000) keyCache.clear();
    keyCache.set(w, (k = keyOf(w)));
  }
  return k;
}

export function wordScore(heard: string, known: string): number {
  if (fold(heard) === fold(known)) return 1;
  const a = cachedKey(heard), b = cachedKey(known);
  if (!a || !b) return 0;
  if (a === b) return 0.97;
  if (isBangla(heard) !== isBangla(known)) {
    const [h, l] = isBangla(heard) ? [heard, known] : [known, heard];
    const k = knownWord(l);
    if (k && fold(k) === fold(h)) return 0.97;
  }
  let s = likeness(a, b);
  const ba = bones(a), bb = bones(b);
  if (ba.length >= 2 && ba === bb) {
    // Rahim and Rahima are different people.
    const endsA = (k: string) => /a$/.test(k);
    return endsA(a) === endsA(b) ? Math.max(s, 0.86) : 0.8;
  }
  if (ba.length >= 3 && bb.length >= 3 && distance(ba, bb) === 1 && s >= 0.6) s = Math.max(s, 0.78);
  // Rahim is not Karim: a different first sound counts heavily.
  if (firstSound(a) !== firstSound(b)) s = Math.min(s, 0.6);
  return Math.min(s, 0.84);
}
const firstSound = (k: string) => (/^[aeiouy]/.test(k) ? "a" : k[0].replace("v", "b").replace("f", "p").replace("c", "k"));
/** Below this a single match is offered, not taken. */
export const SURE_NAME = 0.85;

export type Named = { name: string; nameBn?: string | null };
const nameWords = (p: Named) => {
  const all = words(`${p.name} ${p.nameBn ?? ""}`);
  const core = all.filter((w) => !TITLE.has(w) && !["মো", "মোঃ", "মোহাম্মদ", "মোসা", "মোছা"].includes(w));
  return core.length ? core : all;
};

/** How well a spoken name fits a stored one, 0..1. */
export function nameScore(heard: string, p: Named): number {
  const hs = words(heard).filter((w) => !TITLE.has(w) && !["মো", "মোহাম্মদ", "মোসা"].includes(w));
  const ks = nameWords(p);
  if (!hs.length || !ks.length) return 0;
  let sum = 0;
  hs.forEach((h, i) => {
    const tries = i === hs.length - 1 ? stems(h) : [h];
    let best = 0;
    for (const k of ks) for (const t of tries) best = Math.max(best, wordScore(t, k) - (t === h ? 0 : 0.01));
    sum += best < 0.65 ? best / 2 : best; // one wrong word outweighs a shared surname
  });
  return sum / hs.length;
}

/** The people a spoken name may mean: one when it is clear, several when close, none when nothing fits. */
export function matchNames<T>(heard: string, list: T[], of: (t: T) => Named, max = 5): T[] {
  const scored = list.map((t) => ({ t, s: nameScore(heard, of(t)) })).filter((x) => x.s >= 0.72).sort((a, b) => b.s - a.s);
  if (!scored.length) return [];
  return scored.filter((x) => x.s >= scored[0].s - 0.08).slice(0, max).map((x) => x.t);
}

/** The model sometimes keeps only the first name: take the surname that follows it in the sentence. */
export function fullName(name: string, text: string): string {
  const ns = words(name), ws = words(text);
  if (ns.length !== 1) return name;
  const i = ws.findIndex((w) => w === ns[0]);
  const next = i >= 0 ? ws[i + 1] : undefined;
  if (!next) return name;
  for (const s of stems(next)) if (SURNAMES.has(fold(s))) return `${name} ${s}`;
  return name;
}
const SURNAMES = set("উদ্দিন উদ্দীন হোসেন হোসাইন রহমান ইসলাম আহমেদ আহমদ আলী আলি মিয়া মিঞা খান চৌধুরী সরকার শেখ মোল্লা মণ্ডল তালুকদার ভূঁইয়া হাওলাদার মজুমদার বেগম আক্তার আখতার খাতুন খানম সুলতানা পারভীন ইয়াসমিন নাহার জাহান রানী রাণী দাস দেবী বিশ্বাস হক করিম");

export const sayName = (p: Named) => banglaName((p.nameBn || "").trim() || p.name);

/** করিম → করিমের, সালমা → সালমার. */
export function of(name: string): string {
  const n = name.trim();
  if (/[ািীুূৃেৈোৌঅআইঈউঊএঐওঔ]$/.test(n)) return `${n}র`;
  if (/[\u0995-\u09b9\u09bc]$/.test(n)) return `${n}ের`;
  if (n.endsWith("ৎ")) return `${n.slice(0, -1)}তের`;
  return `${n} এর`;
}
export const to = (name: string) => (/[\u0980-\u09ff]$/.test(name) ? `${name}কে` : `${name} কে`);

export function listBn(items: string[], max = 5): string {
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  if (more > 0) return `${shown.join(", ")} এবং আরও ${bn(more)}টি`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} এবং ${shown[shown.length - 1]}` : (shown[0] ?? "");
}

// ---- medicines ----
export function doseOf(v: unknown): string | null {
  const s = toAscii(String(v ?? "")).replace(/\s/g, "").replace(/-/g, "+");
  if (!/^\d(\.5)?(\+\d(\.5)?){1,3}$/.test(s)) return null;
  const parts = s.split("+").map(Number);
  if (parts.every((p) => p === 0) || parts.some((p) => p > 5)) return null;
  return parts.map((p) => String(p)).join("+");
}
export function durationOf(v: unknown): string | null {
  const s = toAscii(String(v ?? "")).trim().toLowerCase();
  if (s === "cont") return s;
  const m = /^(\d{1,3})\s*([dwm])$/.exec(s);
  if (!m || Number(m[1]) < 1) return null;
  const n = Number(m[1]);
  return n > ({ d: 365, w: 52, m: 24 } as Record<string, number>)[m[2]] ? null : `${n}${m[2]}`;
}
/** "দিনে তিনবার": per day, not for days. */
export const perUnit = (w = "") => /^(দিনে|সপ্তাহে|মাসে)$/.test(w);
/** "পাঁচ দিন", "এক মাস" said in a medicine order. */
export function durationIn(text: string): string | null {
  const ws = words(text);
  for (const x of numbersIn(text)) {
    const u = perUnit(ws[x.end]) ? null : unitOf(ws[x.end]);
    if (u) return durationOf(`${x.n}${u}`);
  }
  return null;
}
export const TIMING_BN: Record<string, string> = {
  after_food: "খাবার পরে", before_food: "খাবার আগে", with_food: "খাবারের সাথে", empty_stomach: "খালি পেটে", bedtime: "ঘুমানোর আগে", prn: "প্রয়োজনে",
};
export function durationBn(d: string): string {
  if (d === "cont") return "চলবে";
  const m = /^(\d+)\s*([dwm])$/.exec(d || "");
  return m ? `${bn(m[1])} ${({ d: "দিন", w: "সপ্তাহ", m: "মাস" } as Record<string, string>)[m[2]]}` : d || "";
}
export function doseBn(d: string): string {
  const p = (d || "").split("+");
  const at = ({ 2: ["সকালে", "রাতে"], 3: ["সকালে", "দুপুরে", "রাতে"], 4: ["সকালে", "দুপুরে", "বিকালে", "রাতে"] } as Record<number, string[]>)[p.length];
  if (!at || p.some((x) => !/^[\d.]+$/.test(x))) return d || "";
  if (p.every((x) => x === "1")) return `দিনে ${bn(p.length)} বার`;
  return p.map((x, i) => (Number(x) ? `${at[i]} ${bn(x)}টি` : "")).filter(Boolean).join(", ");
}

/** Consonant outline of a medicine name, alike for "সেকলো", "Seclo" and "Seklo". */
export function drugKey(w: string): string {
  const l = latin(w)
    .replace(/ph/g, "f").replace(/x/g, "ks").replace(/ck|q|c(?=[aou]|$|[^eihy])/g, "k").replace(/c(?=[eiy])/g, "s")
    .replace(/z/g, "j").replace(/v|w/g, "b").replace(/th/g, "t").replace(/[kgdbp]h/g, (m) => m[0]).replace(/sh/g, "s").replace(/y/g, "i");
  return ((/^[aeiou]/.test(l) ? "a" : "") + l.replace(/[aeiouh]/g, "")).replace(/(.)\1+/g, "$1");
}
export function drugScore(heard: string, known: string): number {
  const a = latin(heard.split(" ")[0] ?? ""), b = latin(known.split(" ")[0] ?? "");
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ka = drugKey(a), kb = drugKey(b);
  const whole = heard.includes(" ") ? likeness(latin(heard.replace(/ /g, "")), known.toLowerCase().replace(/[^a-z]/g, "")) : 0;
  return Math.max(whole, 0.55 * likeness(ka, kb) + 0.45 * likeness(a, b) + (ka === kb && ka.length >= 2 ? 0.1 : 0));
}

// ---- speech ----
const SPOKEN: [RegExp, string][] = [
  [/(\d)\s*mg\/d?l\b/gi, "$1 মিলিগ্রাম প্রতি ডেসিলিটার"],
  [/(\d)\s*g\/d?l\b/gi, "$1 গ্রাম প্রতি ডেসিলিটার"],
  [/(\d)\s*mg\/ml\b/gi, "$1 মিলিগ্রাম প্রতি মিলিলিটার"],
  [/(\d)\s*(?:u?IU|mIU|µIU)\/l\b/gi, "$1 আই ইউ প্রতি লিটার"],
  [/(\d)\s*mmol\/l\b/gi, "$1 মিলিমোল প্রতি লিটার"],
  [/(\d)\s*(?:ng|pg)\/ml\b/gi, "$1 প্রতি মিলিলিটার"],
  [/(\d+)\s*\/\s*(\d+)/g, "$1 বাই $2"],
  [/(\d)\s*mg\b/gi, "$1 মিলিগ্রাম"],
  [/(\d)\s*mcg\b/gi, "$1 মাইক্রোগ্রাম"],
  [/(\d)\s*ml\b/gi, "$1 মিলিলিটার"],
  [/(\d)\s*g\b/gi, "$1 গ্রাম"],
  [/(\d)\s*%/g, "$1 শতাংশ"],
  [/(\d)\.(\d)/g, "$1 দশমিক $2"],
  [/\bDr\.?\s/g, "ডাক্তার "],
  [/\bTab\.?\s/g, ""],
  [/\bCap\.?\s/g, ""],
  [/\bA4\b/gi, "এ ফোর"],
  [/\bA5\b/gi, "এ ফাইভ"],
  [/[·•|]/g, ", "],
];

const NAME_TITLE = new Set(["md", "mohd", "mohammad", "muhammad", "mst", "most", "mosammat", "mrs", "mr", "ms", "dr", "sk", "miss", "baby"]);

/** A stored chamber name as it should be said: add চেম্বার only when the name does not already say it. */
export function chamberSaid(name: string): string {
  const n = String(name ?? "").trim();
  if (!n) return "চেম্বার";
  return /চেম্বার|ক্লিনিক|\bchamber\b|\bclinic\b/i.test(n) ? n : `${n} চেম্বার`;
}

const latinKey = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A run of Latin words that is a person's name, read with the clinic name list. */
function speakNameRun(run: string): string | null {
  const parts = run.split(/\s+/).map((w) => latinKey(w)).filter(Boolean);
  if (parts.length < 2) return null;
  if (!parts.every((w) => NAME_TITLE.has(w) || knownWord(w))) return null;
  return banglaName(run);
}

function speakLatin(word: string): string {
  const key = latinKey(word);
  if (!key) return word;
  return SPEECH_WORDS.get(key) ?? word;
}
/** Pages the doctor can open by voice. Longer names are tried first. */
export const DOCTOR_PAGES: { id: string; path: string; title: string; keys: string[] }[] = [
  { id: "queue_setup", path: "/queue/setup", title: "ওয়েটিং স্ক্রিনের সেটআপ", keys: ["ওয়েটিং স্ক্রিনের সেটআপ", "ওয়েটিং স্ক্রিন", "স্ক্রিন সেটআপ", "কিউ সেটআপ", "সিরিয়াল সেটআপ", "queue setup"] },
  { id: "print_profiles", path: "/print-profiles", title: "প্রিন্ট প্রোফাইল", keys: ["প্রিন্ট প্রোফাইল", "প্রিন্ট সেটিং", "print profile"] },
  { id: "my_items", path: "/my-items", title: "আমার আইটেম", keys: ["আমার আইটেম", "মাই আইটেম", "my items"] },
  { id: "appointments", path: "/appointments", title: "অ্যাপয়েন্টমেন্ট", keys: ["অ্যাপয়েন্টমেন্ট", "অ্যাপয়েন্টমেন্টস", "appointment"] },
  { id: "assistants", path: "/assistants", title: "সহকারী", keys: ["সহকারী", "অ্যাসিস্ট্যান্ট", "এসিস্ট্যান্ট", "assistant"] },
  { id: "chambers", path: "/chambers", title: "চেম্বার", keys: ["চেম্বার", "chamber"] },
  { id: "accounts", path: "/accounts", title: "অ্যাকাউন্ট", keys: ["অ্যাকাউন্ট", "একাউন্ট", "আকাউন্ট", "অাকাউন্ট", "হিসাব", "account"] },
  { id: "patients", path: "/patients", title: "রোগী", keys: ["রোগী তালিকা", "রোগীদের তালিকা", "রোগীদের পাতা", "রোগী ট্যাব", "রোগী পাতা", "পেশেন্ট তালিকা", "পেশেন্টস", "patients"] },
  { id: "reports", path: "/reports", title: "রিপোর্ট", keys: ["রিপোর্ট", "report"] },
  { id: "library", path: "/library", title: "লাইব্রেরি", keys: ["লাইব্রেরি", "library"] },
  { id: "profile", path: "/profile", title: "প্রোফাইল", keys: ["প্রোফাইল", "profile"] },
  { id: "billing", path: "/billing", title: "বিলিং", keys: ["বিলিং", "সাবস্ক্রিপশন", "billing"] },
  { id: "queue", path: "/queue", title: "সিরিয়াল", keys: ["কিউ", "সিরিয়াল ট্যাব", "সিরিয়াল পাতা", "সিরিয়ালের পাতা", "আজকের সিরিয়াল", "queue"] },
  { id: "rx", path: "/rx-editor", title: "প্রেসক্রিপশন", keys: ["প্রেসক্রিপশনের পাতা", "প্রেসক্রিপশন", "এডিটর", "আরএক্স", "rx editor"] },
];

const hasKey = (text: string, key: string) => {
  const t = fold(norm(text));
  const k = fold(norm(key));
  return k.length > 0 && (t === k || t.includes(k));
};

/** Which doctor page a sentence names, if any. */
export function pageIn(text: string): { id: string; path: string; title: string } | null {
  let best: { id: string; path: string; title: string; n: number } | null = null;
  for (const p of DOCTOR_PAGES) {
    for (const key of p.keys) {
      if (!hasKey(text, key)) continue;
      if (!best || key.length > best.n) best = { id: p.id, path: p.path, title: p.title, n: key.length };
    }
  }
  return best ? { id: best.id, path: best.path, title: best.title } : null;
}

export const pageById = (id: string) => DOCTOR_PAGES.find((p) => p.id === id) ?? null;

const NAV = /খোল|যাও|যাই|দেখাও|ওপেন|\bopen\b|ট্যাব|পাতা|পেজ|স্ক্রিন/;
const ADD = /এড|অ্যাড|\badd\b|যোগ|তৈরি|নতুন|বানাও|বানাই/;
const CHAMBER_SKIP = new Set(
  "চেম্বার চেম্বারের চেম্বারে চেম্বারটা চেম্বারটি chamber এড অ্যাড add যোগ করো করুন কর দাও দিন নতুন একটি একটা তৈরি বানাও বানাই করে নামে নাম ট্যাব টা টি টো পাতা পেজ যাও খোলো খুলে দেখাও ওপেন open আমার একটা চেম্বার".split(" ").map(fold),
);

/** The chamber name left after the command words are taken out. */
export function chamberNameIn(text: string): string {
  return words(text)
    .filter((w) => !CHAMBER_SKIP.has(fold(w)) && !/^চেম্বার/.test(w))
    .join(" ");
}

/** Drop a leading "স্পন্দন" so a typed command is read the same way as a spoken one. */
export function stripWake(text: string): string {
  const raw = String(text ?? "");
  const m = raw.match(/^\s*(?:(?:এই|হেই|হ্যালো|হেলো|ও|শোনো|শুনো|আচ্ছা|ওহে)[,،\s]+)?(?:স্পন্দন|স্পন্দোন|স্পন্দনা|স্পন্ডন|সপন্দন|স্পন্দান|spondon|spandan)\s*[,،:।.]?\s*/i);
  return m ? raw.slice(m[0].length).trim() : raw.trim();
}

const HEAR: [RegExp, string][] = [
  [/\b(?:advaice|advais|edvice|advyce)\b/gi, "Advice"],
  [/এডভাইজ|এডভাইস|অ্যাডভাইজ|অ্যাডভাইস|অ্যাডভাইচ/g, "অ্যাডভাইস"],
  [/চিফ\s*কমপ্লেন(?:ট|্ট)?|চিপ\s*কমপ্লেইন|চিফ\s*কমপ্লেন|চিফকমপ্লেইন/g, "চিফ কমপ্লেইন"],
  [/হিস্টোরি|হিস্ট্রি|হিস্টোরির/g, "হিস্টরি"],
  [/ডায়াগনসিস|ডায়াগনোসিস|ডাইগনোসিস/g, "ডায়াগনোসিস"],
  [/ইনভেস্টিগেসন|ইনভেস্টিগেশন|ইনভেস্টিগেইশন/g, "ইনভেস্টিগেশন"],
  [/রাইট\s*এডিটর|আরএক্স\s*এডিটর|আর\s*এক্স\s*এডিটর/g, "Rx Editor"],
  [/\b(?:picturs|picures|picturs)\b/gi, "Pictures"],
  [/পিকচার্স|পিকচারস|পিকচর/g, "পিকচার"],
  [/নপা(?!\p{L})/gu, "নাপা"],
  [/সিকলো|সিক্লো|সেক্লো/g, "সেকলো"],
  [/সার্জেল|সারজেল/g, "সার্জেল"],
  [/ফেকসো|ফেক্সো/g, "ফেক্সো"],
  [/মোনাস|মোনাশ/g, "মোনাস"],
  [/\b(?:burat|birat|birati|biroti|biriti)\b/gi, "বিরতি"],
  [/বরাতি|বিরোতি|বিরতী|বিরাটি/g, "বিরতি"],
  [/নামা[জয]\s*ের\s*বাত/g, "নামাজের বিরতি"],
  [/নামা[জয]/g, "নামাজ"],
  [/আজকের\s*কিপ/g, "আজকের কিউ"],
  [/কিপ(?=\s*(?:খোল|খুলে|দেখাও|দেখা|ট্যাব|পাতা|তে\s*যা))/g, "কিউ"],
  [/প্রিবিউ|প্রিব্যু/g, "প্রিভিউ"],
  [/রাই\s*প্রিভিউ/g, "লাইভ প্রিভিউ"],
  [/নাপাশো/g, "নাপা পাঁচশো"],
];

/** Common hearing mistakes in section names and a few medicine brands. Quoted lines stay as spoken. */
export function hearFix(text: string): string {
  const raw = String(text ?? "");
  const quotes: string[] = [];
  const held = raw.replace(/["'“”‘’«»][^"'“”‘’«»]+["'“”‘’«»]/g, (q) => {
    quotes.push(q);
    return `\u0000${quotes.length - 1}\u0000`;
  });
  let t = held;
  for (const [re, to] of HEAR) t = t.replace(re, to);
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => quotes[Number(i)] ?? "");
}

const BRAND_HOLD = set(
  "স্পন্দন add এড অ্যাড যোগ করো করুন দাও দিন লিখো section সেকশন সেকশনে advice অ্যাডভাইস চিফ কমপ্লেইন হিস্টরি ওষুধ ওষুধটি ট্যাবলেট ক্যাপসুল সিরাপ দিনে বার রাতে সকালে দুপুরে খাবার পরে আগে খালি পেটে সরাও সরিয়ে বাদ মুছে মুছো delete remove ডিলিট ডিলেট বদলাও বদলে ওটা শেষ শেষের বন্ধ থামাও থামান নামাজ নামাজের নামায বিরতি ব্রেক বিশ্রাম স্ক্রিন স্ক্রিনে দেখাও দেখাও সিরিয়াল কিউ চেম্বার কানের পর্দা লাল pictures পিকচার প্রিভিউ লাইভ ওয়েটিং জরুরি ঘোষণা দেরি আসেনি স্কিপ বাকি নম্বর নম্বরকে পাঁচ বিশ পনেরো আশি preview waiting room screen queue live editor tab setup",
);

/** Brand repair is for a medicine order. Clinic sentences must keep their own words. */
export function medicineTalk(text: string): boolean {
  const t = norm(text);
  return /ওষুধ|ঔষধ|মেডিসিন|\bmedicine\b|প্রেসক্রিপশনে|ট্যাবলেট|ক্যাপসুল|সিরাপ|মিলিগ্রাম|দিনে|বেলা|সকালে|দুপুরে|রাতে|খাবার|খালি\s*পেট|নাপা|সেকলো|সার্জেল|ফেক্সো|মোনাস/.test(t)
    || /\b(?:napa|seclo|sergel|fexo|monas)\b/i.test(text);
}

/** Pull a heard medicine name toward a known brand when only one brand is close. Quoted pad lines stay as spoken. */
export function repairBrands(text: string, brands: string[]): string {
  if (!brands.length) return text;
  const lower = brands.map((b) => b.toLowerCase());
  const quotes: string[] = [];
  const held = String(text ?? "").replace(/["'“”‘’«»][^"'“”‘’«»]+["'“”‘’«»]/g, (q) => {
    quotes.push(q);
    return `\u0000${quotes.length - 1}\u0000`;
  });
  const fixed = held.replace(/[\p{L}\p{M}\p{N}]+/gu, (w) => {
    const n = fold(norm(w));
    if (n.length < 3 || BRAND_HOLD.has(n) || /^\d+$/.test(n)) return w;
    if (numbersIn(w).length || small(w) !== null) return w;
    const ranked = lower
      .map((b, i) => ({ b: brands[i], s: drugScore(w, b) }))
      .filter((x) => x.s >= 0.86)
      .sort((a, b) => b.s - a.s);
    if (!ranked.length) return w;
    if (ranked[1] && ranked[1].s >= ranked[0].s - 0.04) return w;
    const latinWord = /[a-z]/i.test(w);
    if (!latinWord && !medicineTalk(text)) return w;
    if (!latinWord && ranked[0].s < 0.93) return w;
    const canon = SPEECH_WORDS.get(ranked[0].b.toLowerCase().split(/\s+/)[0] ?? "") ?? ranked[0].b;
    if (fold(norm(w)) === fold(norm(canon)) || latin(w) === ranked[0].b.toLowerCase()) return w;
    return ranked[0].s >= 0.9 ? canon : w;
  });
  return fixed.replace(/\u0000(\d+)\u0000/g, (_, i) => quotes[Number(i)] ?? "");
}

const RX_WRITE = /এড|অ্যাড|\badd\b|যোগ|লিখ|দাও|দিন|রাখো|রাখুন|বসাও|ঢুকাও|\bwrite\b|\bput\b|করো|করুন/;
const RX_QUOTE = /["'“”‘’«»]([^"'“”‘’«»]+)["'“”‘’«»]/;

/** Pad sections a doctor can fill by voice. Longer names are tried first. */
export const RX_SECTIONS: { id: string; title: string; keys: string[] }[] = [
  { id: "cc", title: "চিফ কমপ্লেইন", keys: ["chief complaints", "chief complaint", "চিফ কমপ্লেইন্ট", "চিফ কমপ্লেইন", "প্রধান অভিযোগ", "complaint"] },
  { id: "hx", title: "হিস্টরি", keys: ["medical history", "drug history", "history", "হিস্টোরি", "হিস্টরি", "হিস্ট্রি", "ইতিহাস"] },
  { id: "oe", title: "পরীক্ষা", keys: ["on examination", "ওএন এক্সামিনেশন", "এক্সামিনেশন", "ফাইন্ডিং", "finding"] },
  { id: "inv", title: "ইনভেস্টিগেশন", keys: ["investigation", "ইনভেস্টিগেশন", "পরীক্ষা নিরীক্ষা", "টেস্ট সেকশন"] },
  { id: "dx", title: "ডায়াগনোসিস", keys: ["diagnosis", "ডায়াগনোসিস", "ডায়াগনসিস", "রোগ নির্ণয়", "নির্ণয়"] },
  { id: "plan", title: "ট্রিটমেন্ট প্ল্যান", keys: ["treatment plan", "ট্রিটমেন্ট প্ল্যান", "চিকিৎসা পরিকল্পনা", "প্ল্যান"] },
  { id: "adv", title: "অ্যাডভাইস", keys: ["advice section", "advice", "অ্যাডভাইস", "এডভাইস", "অ্যাডভাইজ", "উপদেশ", "পরামর্শ"] },
  { id: "fu", title: "ফলোআপ", keys: ["follow up", "followup", "ফলো আপ", "ফলোআপ"] },
  { id: "physio", title: "ফিজিওথেরাপি", keys: ["physiotherapy", "ফিজিওথেরাপি", "ফিজিও"] },
  { id: "diet", title: "ডায়েট", keys: ["diet chart", "diet", "ডায়েট চার্ট", "ডায়েট", "খাদ্য তালিকা"] },
  { id: "glass", title: "চশমা", keys: ["eye glass", "glasses", "চশমা"] },
  { id: "rx", title: "ওষুধ", keys: ["medicine section", "rx section", "ওষুধের সেকশন", "ঔষধের সেকশন", "ওষুধ সেকশন", "ঔষধ সেকশন"] },
];

const HX_KIND: [RegExp, string][] = [
  [/অ্যালার্জি|এলার্জি|\ballergy\b/, "allergy"],
  [/পারিবারিক|\bfamily\b/, "family"],
  [/সার্জার|অপারেশন|\bsurgical\b/, "surgical"],
  [/ড্রাগ\s*হিস্ট|ওষুধের\s*ইতিহাস|\bdrug history\b/, "drug"],
  [/ব্যক্তিগত|\bpersonal\b/, "personal"],
  [/ইনভেস্টিগেশন\s*হিস্ট|investigation history/, "investigation"],
];
const MEAL_KIND: [RegExp, string][] = [
  [/ভোর|\bearly\b/, "early"],
  [/মধ্য\s*সকাল|mid[\s-]?morning/, "midmorning"],
  [/দুপুর|লাঞ্চ|\blunch\b/, "lunch"],
  [/বিকাল|বিকেল|\bafternoon\b/, "afternoon"],
  [/রাতের|ডিনার|\bdinner\b/, "dinner"],
  [/ঘুম|\bbedtime\b/, "bedtime"],
  [/নাস্তা|সকাল|\bbreakfast\b/, "breakfast"],
];
const RX_DROP = [
  "rx editor tab", "rx editor", "rx এডিটর", "আরএক্স এডিটর", "প্রেসক্রিপশন এডিটর", "প্রেসক্রিপশনের পাতা",
  "অ্যালার্জি", "এলার্জি", "allergy", "পারিবারিক", "family", "সার্জারি", "অপারেশন", "surgical",
  "ড্রাগ হিস্টরি", "ওষুধের ইতিহাস", "drug history", "ব্যক্তিগত", "personal",
  "ভোরে", "ভোর", "early", "মধ্য সকাল", "midmorning", "দুপুরের খাবার", "দুপুর", "লাঞ্চ", "lunch",
  "বিকালের নাস্তা", "বিকাল", "বিকেল", "afternoon", "রাতের খাবার", "ডিনার", "dinner", "ঘুমানোর আগে", "bedtime",
  "সকালের নাস্তা", "নাস্তা", "breakfast",
  ...RX_SECTIONS.flatMap((s) => s.keys),
].sort((a, b) => b.length - a.length);
const RX_SKIP = set(
  "tab ট্যাব section সেকশন সেকশনে সেকশনের এর এ তে য় add এড অ্যাড যোগ করো করুন কর দাও দিন লিখো লিখে লিখুন রাখো রাখুন বসাও ঢুকাও একটা একটি লাইন করে দিয়ে প্রেসক্রিপশনে প্রেসক্রিপশনের প্রেসক্রিপশন write put থেকে সরাও সরিয়ে বাদ মুছে মুছো delete remove বদলাও বদলে পরিবর্তন কে",
);

export type PadHint = { lists?: { id: string; title: string }[]; forms?: { id: string; title: string }[] };

/** Specialty form titles a doctor may name. Longer names are tried first. */
export const RX_FORMS: { id: string; title: string; keys: string[] }[] = [
  { id: "ent-exam", title: "ENT exam", keys: ["ent exam", "ইএনটি এক্সাম", "ইএনটি পরীক্ষা", "কানের পরীক্ষা"] },
  { id: "gyne-exam", title: "Gynae exam", keys: ["gynae exam", "গাইনি এক্সাম", "গাইনি পরীক্ষা"] },
  { id: "gyne-history", title: "Gynae & obstetric", keys: ["gynae history", "obstetric history", "গাইনি হিস্টরি"] },
  { id: "breast-exam", title: "Breast exam", keys: ["breast exam", "ব্রেস্ট এক্সাম"] },
  { id: "breast-history", title: "Breast history", keys: ["breast history", "ব্রেস্ট হিস্টরি"] },
  { id: "eye-exam", title: "Eye exam", keys: ["eye exam", "চোখের পরীক্ষা", "আই এক্সাম"] },
  { id: "eye-history", title: "Eye history", keys: ["eye history", "চোখের ইতিহাস"] },
  { id: "oncology-exam", title: "Oncology exam", keys: ["oncology exam", "ক্যান্সার পরীক্ষা"] },
  { id: "oncology-history", title: "Oncology history", keys: ["oncology history"] },
  { id: "oncology-treatment", title: "Oncology treatment", keys: ["oncology treatment"] },
  { id: "oncology-staging", title: "Cancer staging", keys: ["cancer staging"] },
  { id: "cardiac-exam", title: "Systemic exam", keys: ["systemic exam", "cardiac exam", "কার্ডিয়াক এক্সাম"] },
  { id: "cardiac-history", title: "Cardiac history", keys: ["cardiac history", "হার্টের ইতিহাস"] },
  { id: "diabetes-exam", title: "Foot exam", keys: ["foot exam", "পায়ের পরীক্ষা"] },
  { id: "diabetes-history", title: "Diabetes history", keys: ["diabetes history", "ডায়াবেটিস হিস্টরি"] },
  { id: "endocrine-exam", title: "Growth and puberty", keys: ["endocrine exam", "growth and puberty"] },
  { id: "endocrine-history", title: "Endocrine history", keys: ["endocrine history"] },
  { id: "child-exam", title: "Child exam", keys: ["child exam", "শিশুর পরীক্ষা"] },
  { id: "child-history", title: "Child history", keys: ["child history", "শিশুর ইতিহাস"] },
  { id: "rheumatology-exam", title: "Joint exam", keys: ["joint exam", "জয়েন্ট এক্সাম"] },
  { id: "vascular-exam", title: "Arterial exam", keys: ["arterial exam", "vascular exam"] },
  { id: "surgery-exam", title: "Surgical exam", keys: ["surgical exam", "সার্জিক্যাল এক্সাম"] },
  { id: "dental-chart", title: "Dental chart", keys: ["dental chart", "দাঁতের চার্ট"] },
  { id: "exam-pictures", title: "Pictures", keys: ["exam pictures", "pictures", "পিকচার ফর্ম", "পিকচার"] },
  { id: "diet-goals", title: "Diet goals", keys: ["diet goals", "ডায়েট গোল"] },
];

function namedHits(text: string, rows: { id: string; title: string; keys: string[] }[]): { id: string; title: string; n: number } | null {
  let best: { id: string; title: string; n: number } | null = null;
  for (const s of rows) {
    for (const key of s.keys) {
      if (!hasKey(text, key)) continue;
      if (!best || key.length > best.n) best = { id: s.id, title: s.title, n: key.length };
    }
  }
  return best;
}

export function rxSectionOf(text: string, pad?: PadHint): { id: string; title: string } | null {
  const lists = (pad?.lists ?? []).map((l) => ({ id: `custom:${l.id}`, title: l.title, keys: [l.title] }));
  const forms = [
    ...RX_FORMS,
    ...(pad?.forms ?? []).map((f) => ({ id: `form:${f.id}`, title: f.title, keys: [f.title] })),
  ];
  const core = namedHits(text, RX_SECTIONS);
  const custom = namedHits(text, lists);
  const form = namedHits(text, forms.map((f) => ({ ...f, id: f.id.startsWith("form:") ? f.id : `form:${f.id}` })));
  const best = [core, custom, form].filter((x): x is { id: string; title: string; n: number } => !!x).sort((a, b) => b.n - a.n)[0];
  return best ? { id: best.id, title: best.title } : null;
}

const RX_PHRASES = [...RX_DROP, ...RX_FORMS.flatMap((f) => f.keys)].sort((a, b) => b.length - a.length).map((p) => words(p)).filter((p) => p.length);
const bare = (w: string) => w.replace(/^[,،.।:;'‘’"“”]+|[,،.।:;'‘’"“”]+$/g, "");
const sameWord = (said: string, key: string, last: boolean) => {
  const w = fold(norm(said)), k = fold(norm(key));
  return w === k || (last && k.length >= 4 && w.startsWith(k) && w.length - k.length <= 3);
};

function extraPhrases(pad?: PadHint) {
  const extra = [...(pad?.lists ?? []).map((l) => l.title), ...(pad?.forms ?? []).map((f) => f.title)].sort((a, b) => b.length - a.length);
  return extra.map((p) => words(p)).filter((p) => p.length);
}

function rxLineIn(text: string, pad?: PadHint): string {
  const quoted = RX_QUOTE.exec(text);
  if (quoted) return quoted[1].replace(/\s+/g, " ").trim();
  const phrases = [...extraPhrases(pad), ...RX_PHRASES];
  const ws = text.split(/\s+/).map(bare).filter(Boolean);
  const kept: string[] = [];
  for (let i = 0; i < ws.length; ) {
    const hit = phrases.find((p) => p.length <= ws.length - i && p.every((k, j) => sameWord(ws[i + j], k, j === p.length - 1)));
    if (hit) {
      i += hit.length;
      continue;
    }
    if (!RX_SKIP.has(fold(norm(ws[i])))) kept.push(ws[i]);
    i++;
  }
  return kept.join(" ").trim();
}

function rxQuotes(text: string): string[] {
  return [...text.matchAll(/["'“”‘’«»]([^"'“”‘’«»]+)["'“”‘’«»]/g)].map((m) => m[1].replace(/\s+/g, " ").trim()).filter(Boolean);
}

function splitLines(line: string): string[] {
  const parts = line
    .split(/\s*(?:।|\n|;)\s*/)
    .flatMap((p) => {
      const bits = p.split(/\s+(?:এবং|আর)\s+/);
      return bits.length > 1 && bits.every((b) => b.trim().length >= 6) ? bits : [p];
    })
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 1);
  return parts.length ? parts : line.trim() ? [line.trim()] : [];
}

function rxLinesIn(text: string, pad?: PadHint): string[] {
  const quotes = rxQuotes(text);
  if (quotes.length) return quotes;
  return splitLines(rxLineIn(text, pad));
}

const RX_UNDO = /ওটা\s*(?:সরাও|সরিয়ে|বাদ)|শেষের?\s*(?:টা|টি|লাইন)?\s*(?:সরাও|সরিয়ে|বাদ|মুছ)|ভুল\s*(?:যোগ|হয়েছে)|আগেরটা\s*(?:সরাও|বাদ)|undo/;
const RX_REMOVE = /সরাও|সরিয়ে\s*দাও|বাদ\s*দাও|কেটে\s*দাও|মুছে\s*দাও|মুছে\s*ফেল|মুছো|\bdelete\b|\bremove\b/;
const RX_EDIT = /বদলাও|বদলে|পরিবর্তন|রিপ্লেস|\breplace\b|\bedit\b/;
const PAD_CUE = /লাইন|প্যাড|প্রেসক্রিপশন|section|সেকশন/;

/** A visit-type or appointment sentence that only happens to name ফলোআপ. */
function queueNotPad(text: string): boolean {
  const t = norm(text);
  if (/সেকশন|লাইন|প্রেসক্রিপশন|প্যাড|লিখ|যোগ/.test(t)) return false;
  if (/ভিজিট/.test(t) && /ফলো\s*আপ|ফলোআপ|রিপোর্ট|নতুন|টাইপ|ধরন|বদলা/.test(t)) return true;
  if (/ফলো\s*আপ|ফলোআপ/.test(t) && /বদলা|ধরন|টাইপ/.test(t)) return true;
  return /ফলো\s*আপ|ফলোআপ/.test(t) && /দিন\s*পর|মাস\s*পর|সপ্তাহ\s*পর|বুক|অ্যাপয়েন্টমেন্ট|আসতে|দেখাতে/.test(t);
}

/** A request to write a line on the open prescription pad. */
export function rxAddIn(text: string, pad?: PadHint): { section: string; text: string; history?: string; meal?: string } | null {
  const said = stripWake(text);
  if (RX_EDIT.test(norm(said)) || queueNotPad(said)) return null;
  const section = rxSectionOf(said, pad);
  if (!section) return null;
  const quoted = RX_QUOTE.test(said);
  if (!quoted && !RX_WRITE.test(norm(said))) return null;
  const lines = rxLinesIn(said, pad);
  const out: { section: string; text: string; history?: string; meal?: string } = { section: section.id, text: lines.join("\n") };
  if (section.id === "hx") out.history = HX_KIND.find(([re]) => re.test(norm(said)))?.[1] ?? "medical";
  if (section.id === "diet") out.meal = MEAL_KIND.find(([re]) => re.test(norm(said)))?.[1] ?? "breakfast";
  return out;
}

/** A request to take a pad line off, including "ওটা সরাও" after a wrong add. */
export function rxRemoveIn(text: string, pad?: PadHint): { last?: boolean; section?: string; text?: string } | null {
  const said = stripWake(text);
  const t = norm(said);
  if (RX_UNDO.test(t)) return { last: true };
  if (!RX_REMOVE.test(t) && !/মুছে\s*দাও|মুছো/.test(t)) return null;
  const section = rxSectionOf(said, pad);
  const quoted = rxQuotes(said);
  if (!section && !quoted.length && !PAD_CUE.test(t)) return null;
  const line = quoted[0] || rxLineIn(said.replace(RX_REMOVE, " "), pad).replace(/^(শেষ|শেষের|শেষেরটা|শেষেরটি|লাইন)\s*/, "").trim();
  const last = /শেষ/.test(t) && !line;
  return { ...(last ? { last: true } : {}), ...(section ? { section: section.id } : {}), ...(line ? { text: line } : {}) };
}

/** A request to change one pad line. */
export function rxEditIn(text: string, pad?: PadHint): { section?: string; text: string; next: string } | null {
  const said = stripWake(text);
  const t = norm(said);
  if (queueNotPad(said)) return null;
  const swapped = /(.+?)\s+কে\s+(.+)/.exec(said);
  const asks = RX_EDIT.test(t) || (!!swapped && /করো|করুন|দাও|দিন/.test(t) && !!rxSectionOf(said, pad));
  if (!asks) return null;
  const quotes = rxQuotes(said);
  const section = rxSectionOf(said, pad);
  if (quotes.length >= 2) return { ...(section ? { section: section.id } : {}), text: quotes[0], next: quotes[1] };
  const tail = /(.+?)\s+কে\s+(.+?)\s*(?:বদলাও|বদলে\s*দাও|পরিবর্তন\s*করো|করো|করুন)\s*$/.exec(said);
  const m = /(.+?)\s*(?:কে\s*)?(?:বদলে|বদলাও|পরিবর্তন\s*করে)\s+(.+)/.exec(said) ?? tail;
  if (!m) {
    if (quotes.length === 1 && section) return { section: section.id, text: quotes[0], next: "" };
    if (section && RX_EDIT.test(t)) return { section: section.id, text: "", next: "" };
    return null;
  }
  const old = rxLineIn(m[1], pad);
  const next = m[2].replace(RX_WRITE, " ").replace(/\s+/g, " ").trim();
  if (!old && section && RX_EDIT.test(t)) return { section: section.id, text: "", next: "" };
  if (!old || !next) return section && RX_EDIT.test(t) ? { section: section.id, text: old, next: "" } : null;
  return { ...(section ? { section: section.id } : {}), text: old, next };
}

export function rxSectionTitle(id: string, pad?: PadHint): string {
  if (id.startsWith("custom:")) return pad?.lists?.find((l) => l.id === id.slice(7) || `custom:${l.id}` === id)?.title ?? "কাস্টম সেকশন";
  if (id.startsWith("form:")) {
    const fid = id.slice(5);
    return pad?.forms?.find((f) => f.id === fid)?.title ?? RX_FORMS.find((f) => f.id === fid)?.title ?? id;
  }
  return RX_SECTIONS.find((s) => s.id === id)?.title ?? id;
}

/**
 * A clear doctor-panel request, read without the model.
 * Sensitive work is refused here so it is never routed as an ordinary page action.
 */
export function doctorPanel(text: string, pad?: PadHint): { refuse: string } | { code: string; slots: Record<string, string> } | null {
  text = stripWake(text);
  const t = norm(text);
  if (!t) return null;
  const removed = rxRemoveIn(text, pad);
  if (removed) {
    const slots: Record<string, string> = {};
    if (removed.last) slots.last = "yes";
    if (removed.section) slots.section = removed.section;
    if (removed.text) slots.text = removed.text;
    return { code: "remove_rx_item", slots };
  }
  const edited = rxEditIn(text, pad);
  if (edited) {
    const slots: Record<string, string> = { text: edited.text };
    if (edited.section) slots.section = edited.section;
    if (edited.next) slots.next = edited.next;
    return { code: "edit_rx_item", slots };
  }
  if (/ডিলিট|ডিলেট|\bdelete\b|মুছে\s*ফেল|মুছে\s*দাও|মুছো/.test(t)) return { refuse: "মুছে ফেলা কথায় করা যায় না। পর্দা থেকে করুন।" };
  if (/লগ\s*আউট|লগআউট|\blogout\b|সাইন\s*আউট/.test(t)) return { refuse: "লগআউট কথায় করা যায় না। পর্দা থেকে করুন।" };
  if (/পাসওয়ার্ড|পাসওয়ার্ড|\bpassword\b/.test(t)) return { refuse: "পাসওয়ার্ড কথায় বদলানো যায় না। পর্দা থেকে করুন।" };
  if (/\bvoid\b|ভয়েড/.test(t) || (/রসিদ/.test(t) && /বাতিল|কাটো|মুছ/.test(t))) return { refuse: "রসিদ বাতিল কথায় করা যায় না। পর্দা থেকে করুন।" };
  if (/ডে\s*ক্লোজ|দিন\s*বন্ধ|হিসাব\s*বন্ধ|day\s*close/.test(t)) return { refuse: "দিনের হিসাব বন্ধ কথায় করা যায় না। পর্দা থেকে করুন।" };
  if (/চেকআউট|পেমেন্ট\s*কর|বিল\s*পরিশোধ|সাবস্ক্রিপশন\s*(কিন|নাও|আপগ্রেড)/.test(t)) return { refuse: "পেমেন্ট কথায় করা যায় না। পর্দা থেকে করুন।" };
  if (/(এসএমএস|\bsms\b|হোয়াটসঅ্যাপ|whatsapp).*(পাঠা|সেন্ড|\bsend\b)/.test(t) || /(পাঠা|সেন্ড).*(এসএমএস|\bsms\b|হোয়াটসঅ্যাপ)/.test(t)) {
    return { refuse: "মেসেজ পাঠানো কথায় করা যায় না। পর্দা থেকে করুন।" };
  }
  const added = rxAddIn(text, pad);
  if (added) {
    if (added.section === "rx") return { code: "add_medicine", slots: added.text ? { medicine: added.text.split("\n")[0] } : {} };
    const slots: Record<string, string> = { section: added.section };
    if (added.text) slots.text = added.text;
    if (added.history) slots.history = added.history;
    if (added.meal) slots.meal = added.meal;
    return { code: "add_rx_item", slots };
  }
  if (/(সহকারী|অ্যাসিস্ট্যান্ট|এসিস্ট্যান্ট|assistant).*(তৈরি|যোগ|নতুন|লক|বন্ধ|নিষ্ক্রিয়|খুলে)/.test(t)) {
    return { refuse: "সহকারী তৈরি বা বন্ধ করা কথায় করা যায় না। পর্দা থেকে করুন।" };
  }

  const chamber = /চেম্বার|\bchamber\b/.test(t);
  if (chamber && ADD.test(t)) return { code: "add_chamber", slots: chamberNameIn(text) ? { chamber: chamberNameIn(text) } : {} };
  if (chamber && /বদলা|সুইচ|অ্যাকটিভ|চালু\s*কর|সিলেক্ট|বেছে\s*নাও|এ\s*যাও/.test(t) && !NAV.test(t.replace(/যাও/g, ""))) {
    const name = chamberNameIn(text);
    if (name) return { code: "switch_chamber", slots: { chamber: name } };
  }
  if (chamber && /বদলা|সুইচ|অ্যাকটিভ|সিলেক্ট/.test(t)) return { code: "switch_chamber", slots: chamberNameIn(text) ? { chamber: chamberNameIn(text) } : {} };
  if (chamber && /কোন\s*কোন|তালিকা|লিস্ট|কয়টা|কতগুলো|কয়টি/.test(t)) return { code: "list_chambers", slots: {} };
  if (/(সহকারী|অ্যাসিস্ট্যান্ট).*(কে|কারা|তালিকা|কয়জন|কতজন)/.test(t) || /(কে|কারা|তালিকা).*(সহকারী|অ্যাসিস্ট্যান্ট)/.test(t)) {
    return { code: "list_my_assistants", slots: {} };
  }
  if (/প্রিন্ট\s*প্রোফাইল/.test(t) && /তালিকা|কয়টা|কোন\s*কোন|লিস্ট/.test(t)) return { code: "list_print_profiles", slots: {} };
  if (/(চার্ট|খাতা|রোগীর\s*পাতা|পেশেন্টের\s*পাতা).*(খোল|দেখাও|যাও)/.test(t) || /(খোল|দেখাও).*(চার্ট|খাতা|রোগীর\s*পাতা)/.test(t)) {
    const name = words(text).filter((w) => !/^(চার্ট|খাতা|খোলো|খুলে|দেখাও|যাও|রোগীর|রোগী|পেশেন্টের|পাতা|এর|র)$/.test(w)).join(" ");
    return { code: "open_patient", slots: name ? { patient: name } : {} };
  }

  if (/কোন\s*চেম্বার|চালু\s*চেম্বার|এখনকার\s*চেম্বার/.test(t) && !ADD.test(t) && !/যাও|বদলা|সুইচ/.test(t)) return { code: "current_chamber", slots: {} };
  const queue = queueTalk(text);
  if (queue) return queue;
  if (/(কারা|কে\s*কে|নাম).*(অপেক্ষা|লাইনে|ওয়েটিং)|অপেক্ষা.*(কারা|নাম)|লাইনে\s*কারা/.test(t)) return { code: "list_waiting", slots: {} };
  if (/টাকা\s*দেয়নি|ফি\s*বাকি|বাকি\s*ফি|কে\s*টাকা\s*দেয়নি|কারা\s*বাকি/.test(t)) return { code: "unpaid_today", slots: {} };
  if (/ফলোআপ|ফলো\s*আপ/.test(t) && /আজ|কারা|তালিকা|আছে/.test(t)) return { code: "today_followups", slots: {} };
  if (/লাইব্রেরি/.test(t) && /খোঁজ|খুঁজ|সার্চ/.test(t)) {
    const query = words(text).filter((w) => !/^(লাইব্রেরি|লাইব্রেরিতে|খোঁজো|খুঁজে|সার্চ|করো|দাও|দেখাও)$/.test(w)).join(" ");
    return { code: "search_library", slots: query ? { query } : {} };
  }
  if (/(আসেনি|আসে\s*নাই|উপস্থিত\s*নাই|স্কিপ|নট\s*হিয়ার)/.test(t)) {
    const serial = serialWord(text);
    const name = patientWords(text);
    return { code: "mark_not_here", slots: { ...(serial ? { serial } : {}), ...(name ? { patient: name } : {}) } };
  }
  if (/ভিজিট\s*শেষ|দেখা\s*শেষ|রোগী\s*শেষ|কাজ\s*শেষ\s*করো/.test(t)) return { code: "finish_visit", slots: {} };
  if (/(ডাকো|ডাকুন|কল\s*করো|ভেতরে\s*আসতে)/.test(t) && !/পরের|নেক্সট|\bnext\b/.test(t)) {
    const serial = serialWord(text);
    const name = patientWords(text);
    if (serial || name) return { code: "call_patient", slots: { ...(serial ? { serial } : {}), ...(name ? { patient: name } : {}) } };
  }
  if (/প্রেসক্রিপশন/.test(t) && /খোল|লিখ|শুরু/.test(t)) {
    const name = patientWords(text);
    if (name) return { code: "open_rx", slots: { patient: name } };
    if (!NAV.test(t) || /এই\s*রোগী|ওর|তার/.test(t)) return { code: "open_rx", slots: {} };
  }

  const page = pageIn(text);
  if (page && (NAV.test(t) || /ট্যাব|পেজ|পাতা/.test(t)) && !/বন্ধ|সরাও|সরিয়ে/.test(t)) return { code: "open_page", slots: { page: page.id } };
  return null;
}

function serialWord(text: string): string {
  const hit = numbersIn(text)[0];
  return hit && /নম্বর|নাম্বার|সিরিয়াল/.test(norm(text)) ? String(hit.n) : "";
}

const QUEUE_SKIP =
  /^(প্রেসক্রিপশন|প্রেসক্রিপশনের|খোলো|খুলে|লিখো|শুরু|করো|ডাকো|ডাকুন|কল|ভেতরে|আসতে|বলো|আসেনি|আসে|নাই|স্কিপ|রোগী|রোগীকে|রোগীর|রোগীটা|এই|ওই|এইটা|ওইটা|উনি|ওনি|কে|এর|নম্বর|নাম্বার|সিরিয়াল|ভিজিট|শেষ|আবার|সামনে|প্রথমে|ফিরিয়ে|আনো|আনুন|উচ্চারণ|প্রোনাউন্স|বাংলায়|বাংলা|নাম|নামের|লিখে|দাও|দিন|করে|বদলাও|বদলে|ধরন|টাইপ|ফলোআপ|রিপোর্ট|নতুন|পেশেন্ট|যোগ|তোলো|লাইনে|কিউতে|বয়স|বছর|ফোন|মোবাইল|এখন|দেখছেন|দেখছি|আছেন|আছে|ভেতরের|পুট|ব্যাক|নেক্সট)$/;

function patientWords(text: string): string {
  return words(text)
    .filter((w) => !QUEUE_SKIP.test(w) && !/^[0-9০-৯]+$/.test(w))
    .join(" ");
}

function queueWho(text: string): Record<string, string> {
  const serial = serialWord(text);
  const name = patientWords(text);
  return { ...(serial ? { serial } : {}), ...(name ? { patient: name } : {}) };
}

/** New / follow-up / report, when the sentence names one. */
export function visitTypeIn(text: string): string {
  const t = norm(text);
  if (/ফলো\s*আপ|ফলোআপ|follow\s*up/.test(t)) return "followup";
  if (/রিপোর্ট|report/.test(t)) return "report";
  if (/নতুন\s*(রোগী|পেশেন্ট)|ভিজিট\s*টাইপ.*নতুন|change to new/.test(t)) return "new";
  return "";
}

const ANNOUNCE: { kind: string; re: RegExp; text: string; textBn: string }[] = [
  { kind: "prayer", re: /নামাজ|নামায|\bnamaz\b|\bnamaj\b/, text: "Prayer break. Visits start again shortly. Please wait.", textBn: "নামাজের বিরতি চলছে। কিছুক্ষণ পর আবার দেখা শুরু হবে। অনুগ্রহ করে অপেক্ষা করুন।" },
  { kind: "emergency", re: /জরুরি|ইমার্জেন্সি|emergency/, text: "The doctor is attending an emergency. Please wait.", textBn: "ডাক্তার একজন জরুরি রোগী দেখছেন। অনুগ্রহ করে অপেক্ষা করুন।" },
  { kind: "late", re: /দেরি|লেট/, text: "The doctor will be a little late. Please wait.", textBn: "ডাক্তার আসতে একটু দেরি হবে। অনুগ্রহ করে অপেক্ষা করুন।" },
  { kind: "break", re: /বিরতি|ব্রেক|বিশ্রাম/, text: "The doctor is on a short break. Please wait.", textBn: "ডাক্তার একটি ছোট বিরতিতে আছেন। অনুগ্রহ করে অপেক্ষা করুন।" },
];

/** Ready waiting-room announcements, or the doctor's own words after ঘোষণা. */
export function announceIn(text: string): { kind: string; text: string; textBn: string } | null {
  const t = norm(text);
  const ready = ANNOUNCE.find((a) => a.kind !== "break" && a.re.test(t));
  if (ready) return { kind: ready.kind, text: ready.text, textBn: ready.textBn };
  if (/ছোট\s*বিরতি|শর্ট\s*ব্রেক|short\s*break/.test(t)) {
    const br = ANNOUNCE.find((a) => a.kind === "break")!;
    return { kind: br.kind, text: br.text, textBn: br.textBn };
  }
  const own = /(?:ঘোষণা|অ্যানাউন্সমেন্ট|announcement)\s*(?:দাও|দিন|করো|করুন)?\s*(.+)$/i.exec(text.trim());
  const said = own?.[1]?.replace(/^(যে|এই|একটা)\s+/, "").trim() ?? "";
  if (said && !/^(দাও|দিন|করো|করুন|বন্ধ|শেষ|সরাও|সরিয়ে|চলছে)$/.test(said) && !/^(বন্ধ|শেষ|সরা|চলছে)/.test(said)) {
    return { kind: "own", text: said, textBn: isBangla(said) ? said : "" };
  }
  return null;
}

/** The doctor is asking to put an announcement up, not merely mentioning prayer, emergency or delay. */
export function wantsAnnounce(text: string): boolean {
  const t = norm(text);
  if (stopBreak(t)) return false;
  return /দাও|দিন|করো|করুন|নাও|যাচ্ছি|স্ক্রিন|দেখাও|বলো|বলুন|জানাও|পজ|থামি|বন্ধ\s*রাখ|অ্যানাউন্স|announcement/.test(t);
}

/** A spoken pause, including the Queue examples that do not name prayer. */
export function asksPause(text: string): boolean {
  const t = norm(text);
  if (stopBreak(t)) return false;
  if ((announceIn(text) && wantsAnnounce(text)) || /বিরতি\s*(নাও|দাও)|ব্রেক\s*(নাও|দাও)|পজ\s*কর|কিউ\s*পজ/.test(t)) return true;
  if (/(?:সিরিয়াল|কিউ).{0,16}(?:বন্ধ|থাম)/.test(t)) return true;
  if (/রোগী\s*পাঠিও\s*না|কাউকে\s*ঢুকতে\s*দিও\s*না|বিশ্রাম\s*(?:নেব|নিচ্ছি|নেবো|নিব)/.test(t)) return true;
  return /(?:বিরতি|ব্রেক)/.test(t) && numbersIn(text).some((x) => /মিনিট/.test(t));
}

/** Bangla spelling said for a call, after উচ্চারণ or বাংলায়. */
export function spokenNameIn(text: string): string {
  const hit = /(?:উচ্চারণ|প্রোনাউন্সিয়েশন|বাংলায়|বাংলা\s*নাম)\s*(?:ঠিক\s*করো|লিখো|দাও|করো)?\s*[:\-]?\s*(.+)$/i.exec(text.trim());
  const said = (hit?.[1] ?? "")
    .replace(/^(যে|এই)\s+/, "")
    .replace(/\s*(ঠিক\s*)?(করো|করুন|দাও|দিন|লিখো|লিখে\s*দাও)$/u, "")
    .trim();
  return said && isBangla(said) && !/^(ঠিক|করো|করুন|দাও|দিন|লিখো)$/.test(said) ? said : "";
}

/** A sentence that is trying to run the clinic app, not ask a health question. */
export function clinicOrder(text: string): boolean {
  return /স্ক্রিন|দেখাও|বিরতি|ব্রেক|বিশ্রাম|নামাজ|নামায|কিউ|সিরিয়াল|ওয়েটিং|প্রিভিউ|জরুরি|ইমার্জেন্সি|দেরি|ঘোষণা|অ্যানাউন্স|burat|birati/.test(norm(text));
}

/** Ending a break: শেষ, বন্ধ, থামাও. Starting one stays with pause. */
function stopBreak(t: string): boolean {
  if (/সিরিয়াল\s*(বন্ধ|থাম)|কিউ\s*(বন্ধ|থাম)/.test(t) && !/বিরতি|ব্রেক|বিশ্রাম|নামাজ|নামায|ঘোষণা|জরুরি|দেরি/.test(t)) return false;
  if (/(?:প্রিভিউ|স্ক্রিন|preview|waiting)/.test(t) && /বন্ধ|সরাও|সরিয়ে/.test(t) && !/বিরতি|ব্রেক|বিশ্রাম|ঘোষণা|নামাজ|নামায/.test(t)) return false;
  return /(?:বিরতি|ব্রেক|বিশ্রাম|burat|birati|নামাজ|নামায|ঘোষণা|অ্যানাউন্সমেন্ট|announcement|জরুরি|দেরি).{0,20}(?:শেষ|বন্ধ|থামা|সরা|বাতিল)|(?:বিরতি|ব্রেক|বিশ্রাম).{0,20}হয়ে\s*গেছে|(?:শেষ|বন্ধ|থামা|সরা).{0,16}(?:বিরতি|ব্রেক|বিশ্রাম|নামাজ|নামায|ঘোষণা|জরুরি|দেরি)|আবার\s*.{0,16}(?:দেখা|সিরিয়াল|লাইন)\s*(?:শুরু|চালু)|(?:সিরিয়াল|লাইন|কিউ)\s*(?:আবার\s*)?চালু|কিউ\s*রিজিউম|রিজিউম\s*কর|ফিরে\s*এসেছি/.test(t);
}

/** Whether the words support the command the model or a learned phrase picked. */
export function saidFits(code: string, text: string): boolean {
  const t = norm(text);
  if (code === "pause_queue") return asksPause(text);
  if (code === "resume_queue") return stopBreak(t);
  if (code === "open_live_screen") return /লাইভ\s*প্রিভিউ|live\s*preview|প্রিভিউ|ওয়েটিং\s*(?:রুম\s*)?স্ক্রিন|waiting\s*room|(?:^|\s)স্ক্রিন(?:\s|$)/.test(t);
  if (code === "add_queue_patient") return /(লাইনে|সিরিয়ালে|কিউতে).*(যোগ|তোলো|ঢোকা)|যোগ\s*করে\s*সিরিয়াল|নতুন\s*রোগী.*(লাইনে|সিরিয়াল)/.test(t);
  if (code === "add_rx_item") return !queueNotPad(text) && !RX_EDIT.test(t);
  if (code === "set_visit_type") return !!visitTypeIn(text) && /(বদলা|ধরন|টাইপ|change|করে\s*দাও|করো)/.test(t);
  return true;
}

/** Break and announcement sentences, for the assistant panel as well as the doctor. */
export function queueBreakTalk(text: string): { code: string; slots: Record<string, string> } | null {
  const got = queueTalk(text);
  return got && (got.code === "pause_queue" || got.code === "resume_queue") ? got : null;
}

/** Clear Queue-tab sentences, read without the model. */
function queueTalk(text: string): { code: string; slots: Record<string, string> } | null {
  const t = norm(text);
  if (/লাইভ\s*প্রিভিউ|live\s*preview|প্রিভিউ|ওয়েটিং\s*(রুম\s*)?স্ক্রিন|waiting\s*room|(?:^|\s)স্ক্রিন\s*(?:খোল|দেখা|চালা|বন্ধ|সরা)/.test(t) && !/সেটআপ|setup/.test(t)) {
    if (/বন্ধ|সরাও|সরিয়ে|শেষ\s*কর/.test(t)) return { code: "open_live_screen", slots: { close: "yes" } };
    if (/খোল|দেখা|চালা|প্রিভিউ|waiting\s*room/.test(t)) return { code: "open_live_screen", slots: {} };
  }
  if (/(কিউ|সিরিয়াল|স্ক্রিন|ওয়েটিং).*(সেটআপ|setup)|সেটআপ\s*(খোল|দেখা)/.test(t)) return { code: "open_page", slots: { page: "queue_setup" } };
  if (/(এখন|এইমাত্র).*(কাকে|কে).*দেখ|ভেতরে\s*কে|এখন\s*কে\s*(আছেন|ভেতরে)|কাকে\s*দেখছেন|now\s*seeing/.test(t)) return { code: "now_seeing", slots: {} };
  if (/(আবার\s*(ডাক|কল)|কল\s*এগেইন|call\s*again|আবার\s*ভেতরে)/.test(t)) return { code: "call_again", slots: queueWho(text) };
  if (/(ফিরিয়ে|পুট\s*ব্যাক|আবার\s*(লাইনে|সিরিয়ালে|সামনে)|put\s*back)/.test(t)) return { code: "put_back", slots: queueWho(text) };
  if (/(সামনে\s*(আন|নিয়ে)|প্রথমে\s*(আন|রাখ)|move to (the )?front|সামনে\s*নিয়ে\s*আস)/.test(t)) return { code: "move_queue", slots: queueWho(text) };
  if (/উচ্চারণ|প্রোনাউন্স|বাংলা\s*নাম|নাম\s*বাংলায়/.test(t)) {
    const nameBn = spokenNameIn(text);
    const who = queueWho(text);
    if (nameBn && who.patient) {
      const drop = new Set(words(nameBn));
      who.patient = words(who.patient).filter((w) => !drop.has(w)).join(" ");
      if (!who.patient) delete who.patient;
    }
    return { code: "set_pronunciation", slots: { ...who, ...(nameBn ? { nameBn } : {}) } };
  }
  if (stopBreak(t)) return { code: "resume_queue", slots: {} };
  const note = announceIn(text);
  if (asksPause(text)) {
    const slots: Record<string, string> = {};
    const min = numbersIn(text).find((x) => /মিনিট/.test(norm(text)));
    if (min) slots.minutes = String(min.n);
    if (note) {
      slots.kind = note.kind;
      slots.text = note.text;
    }
    if (/স্ক্রিন/.test(t) && /দেখা|খোল|চালা|দাও|দিন/.test(t)) slots.show = "yes";
    return { code: "pause_queue", slots };
  }
  if (/(লাইনে|সিরিয়ালে|কিউতে).*(যোগ|তোলো|ঢোকা)|যোগ\s*করে\s*সিরিয়াল|নতুন\s*রোগী.*(লাইনে|সিরিয়াল)/.test(t)) {
    const slots = queueWho(text);
    const age = numbersIn(text).find((x) => x.n <= 120);
    if (age && /বয়স|বছর/.test(t)) slots.age = String(age.n);
    const kindAdd = visitTypeIn(text);
    if (kindAdd) slots.kind = kindAdd;
    return { code: "add_queue_patient", slots };
  }
  const kind = visitTypeIn(text);
  if (kind && /ভিজিট/.test(t) && /(বদলা|ধরন|টাইপ|change|করে\s*দাও|করো|করুন)/.test(t)) return { code: "set_visit_type", slots: { ...queueWho(text), kind } };
  if (kind && /(বদলা|ধরন|টাইপ|change)/.test(t)) return { code: "set_visit_type", slots: { ...queueWho(text), kind } };
  return null;
}

/** What the voice should read for a reply shown on screen. */
export function speakable(text: string): string {
  let t = toAscii(text).replace(/(\d),(\d{3})/g, "$1$2");
  t = t.replace(/\b(\d(?:\.5)?(?:\+\d(?:\.5)?){1,3})\b/g, (d) => doseBn(d));
  t = toAscii(t);
  for (const [re, r] of SPOKEN) t = t.replace(re, r);
  t = t.replace(/\d+/g, (d) => {
    const n = Number(d);
    if (d.length > 7 || (d.length > 1 && d.startsWith("0"))) return [...d].map((c) => banglaNumber(Number(c))).join(" ");
    if (n >= 100_000) {
      const rest = n % 100_000;
      return `${banglaNumber(Math.floor(n / 100_000))} লাখ${rest ? ` ${banglaNumber(rest)}` : ""}`;
    }
    return banglaNumber(n);
  });
  t = t.replace(/[A-Za-z][A-Za-z.'’-]*(?:\s+[A-Za-z][A-Za-z.'’-]*)+/g, (run) => speakNameRun(run) ?? run);
  t = t.replace(/[A-Za-z][A-Za-z0-9']*/g, speakLatin);
  t = t.replace(/চেম্বার(?:\s+চেম্বার)+/g, "চেম্বার").replace(/ক্লিনিক(?:\s+ক্লিনিক)+/g, "ক্লিনিক");
  return t.replace(/\s+/g, " ").trim();
}
