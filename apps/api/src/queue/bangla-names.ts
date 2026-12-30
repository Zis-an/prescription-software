/**
 * Patients' names in the script the voice reads best. Most names are typed in
 * English letters, which a Bangla voice reads poorly, so each word is looked
 * up: hand-checked list, learned list, spelling variants, name endings, and
 * last sound rules. All of it runs offline.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NAME_WORDS } from "./name-words";

export const isBangla = (t: string) => /[\u0980-\u09ff]/.test(t);

const LETTERS_BN: Record<string, string> = {
  a: "এ", b: "বি", c: "সি", d: "ডি", e: "ই", f: "এফ", g: "জি", h: "এইচ", i: "আই", j: "জে", k: "কে", l: "এল", m: "এম",
  n: "এন", o: "ও", p: "পি", q: "কিউ", r: "আর", s: "এস", t: "টি", u: "ইউ", v: "ভি", w: "ডব্লিউ", x: "এক্স", y: "ওয়াই", z: "জেড",
};

// NFC writes these as a letter and a dot.
const Y = "য\u09bc";
const R = "ড\u09bc";
const RH = "ঢ\u09bc";
const HAS = "্";

// English letters → Bangla, by sound

/** Independent vowel and its sign. */
const VOWEL: Record<string, [string, string]> = {
  o: ["অ", ""], a: ["আ", "া"], i: ["ই", "ি"], u: ["উ", "ু"], ri: ["ঋ", "ৃ"], e: ["এ", "ে"], oi: ["ঐ", "ৈ"], O: ["ও", "ো"], ou: ["ঔ", "ৌ"],
};

const CONS: Array<[string, string]> = [
  ["chh", "ছ"], ["kh", "খ"], ["gh", "ঘ"], ["ch", "চ"], ["jh", "ঝ"], ["th", "থ"], ["dh", "ধ"], ["ph", "ফ"], ["bh", "ভ"], ["sh", "শ"],
  ["k", "ক"], ["q", "ক"], ["g", "গ"], ["c", "ক"], ["j", "জ"], ["z", "জ"], ["t", "ত"], ["d", "দ"], ["n", "ন"], ["p", "প"],
  ["f", "ফ"], ["b", "ব"], ["v", "ভ"], ["m", "ম"], ["r", "র"], ["l", "ল"], ["s", "স"], ["h", "হ"], ["x", "ক্স"],
];

type Tok = { c?: string; v?: string; src: string };

/** Spellings that mean the same sound, brought to one form before sounding out. */
function tidy(word: string): string {
  return word
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/que$/, "k")
    .replace(/qu(?=[aeiou])/g, "k")
    .replace(/^yea/, "ya")
    .replace(/^you/, "yu")
    .replace(/^e[ai](?=[^aeiou])/, "i")
    .replace(/^chri/, "kri")
    .replace(/oud$/, "ud")
    .replace(/(.)\1{2,}/g, "$1$1")
    .replace(/([bcdfgjklmnpst])\1h/g, "$1h")
    .replace(/([^aeiou])ie$/, "$1i")
    .replace(/([^aeiou])ey$/, "$1i")
    .replace(/(in|il|im|ir)e$/, "$1")
    .replace(/^(.{3,}[^aeiouw]|.{2,}i)ah$/, "$1a");
}

function tokens(w: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const vowelAt = (k: number) => /[aeiou]/.test(w[k] ?? "");
  while (i < w.length) {
    const rest = w.slice(i);
    const two = rest.slice(0, 2);
    const ch = rest[0];
    const end = (n: number) => i + n === w.length;
    const prev = out[out.length - 1];
    const firstVowel = !out.some((t) => t.v);
    const put = (n: number, t: Omit<Tok, "src">) => {
      out.push({ ...t, src: rest.slice(0, n) });
      i += n;
    };
    if (two === "ee") put(2, { v: "i" });
    else if (two === "oo") put(2, { v: "u" });
    else if (two === "aa") put(2, { v: "a" });
    else if (two === "ou" || two === "au" || two === "ao") put(2, { v: "ou" });
    else if ((two === "oi" || two === "oy") && !vowelAt(i + 2) && (i === 0 || (firstVowel && !end(2)))) put(2, { v: "oi" });
    else if ((two === "ow" || two === "aw") && !vowelAt(i + 2)) {
      if (two === "ow" && firstVowel && !end(2) && /^(s|sh|m|ch|g|n|t|k)/.test(w) && !/^now/.test(w)) put(2, { v: "ou" });
      else {
        put(1, { v: ch });
        put(1, { v: "O" });
      }
    } else if (two === "ea") put(2, { v: "i" });
    else if (ch === "a") put(1, { v: "a" });
    else if (ch === "o") {
      const after = rest[1] ?? "";
      let v = "O";
      if (i === 0) v = /^o[rbn]/.test(w) ? "o" : "O";
      else if (end(1)) v = prev?.c && out[out.length - 2]?.c ? "o" : "O";
      else if (after === "y") v = "o";
      else if (firstVowel) v = /^(r|pr|br|p)/.test(w) && !/^[shm]/.test(after) ? "o" : /^(k|t)/.test(w) && after === "n" ? "o" : "O";
      else v = /^(n|y|t|l|b|r)/.test(after) || /[bmj]/.test(w[i - 1]) ? "o" : "O";
      put(1, { v });
    } else if (/[eiu]/.test(ch)) put(1, { v: ch });
    else if (ch === "y") {
      if (i === 0) {
        put(1, { v: "i" });
        if (vowelAt(1) && w[1] !== "u") out.push({ c: Y, src: "y" });
      } else if (prev?.c && !vowelAt(i + 1) && !end(1)) {
        put(1, { v: "a" });
        out.push({ v: "i", src: "y" });
      } else if (vowelAt(i + 1) || prev?.v) put(1, { c: Y });
      else put(1, { v: "i" });
    } else if (ch === "w") {
      if (prev?.c && vowelAt(i + 1) && (i === 1 ? /^[sdj]/.test(w) : w[i - 1] === "n")) put(1, { c: "ব" });
      else {
        put(1, { v: "O" });
        if (vowelAt(i + 1)) out.push({ c: Y, src: "w" });
      }
    } else if (two === "ng" && !vowelAt(i + 2)) put(2, { c: "ং" });
    else if (two === "ck") put(2, { c: "ক" });
    else if (ch === "c" && /^c[eiy]/.test(rest)) put(1, { c: "স" });
    else if (two === "ri" && i === 1 && /^(h|kri[st])/.test(w) && !vowelAt(3)) put(2, { v: "ri" });
    else {
      const hit = CONS.find(([k]) => rest.startsWith(k));
      if (hit) put(hit[0].length, { c: hit[1] });
      else i++;
    }
  }
  return out;
}

/** Pairs that Bangla writes joined. */
const JOINED = new Set(["ন্ত", "ন্দ", "ন্থ", "ন্ধ", "স্ত", "স্থ", "স্ক", "ম্প", "ম্ব", "ম্ভ", "ক্ত", "প্ত", "ব্দ", "ল্প", "ঞ্চ", "ঞ্জ", "ঙ্ক", "ঙ্গ", "ষ্প"]);

/** A guess by sound, for words no list knows. */
export function soundOut(word: string): string {
  const t = tokens(tidy(word));
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const { c, v } = t[i];
    const prev = t[i - 1];
    const next = t[i + 1];
    if (v) {
      if (prev?.c && prev.c !== "ং") out += VOWEL[v][1];
      else if (prev?.v && (v === "a" || v === "e" || (v === "O" && t[i].src === "o" && prev.v !== "e"))) out += Y + VOWEL[v][1];
      else out += VOWEL[v][0];
      continue;
    }
    if (!c) continue;
    const second = next?.c;
    const first = c === "ন" && second && "চছজঝ".includes(second) ? "ঞ" : c === "ন" && second && "কখগঘ".includes(second) ? "ঙ" : c;
    out += first;
    if (!second || c === "ং" || second === "ং" || c === Y) continue;
    if (second === Y) {
      out += HAS + "য";
      i++;
    } else if (second === "র") {
      if (i === 0 && !"হনল".includes(c)) out += HAS;
    } else if (c === "র") {
      if (i > 0 && second !== "হ") out += HAS;
    } else if (first === second || JOINED.has(first + HAS + second) || next.src === "w" || (i === 0 && "সশ".includes(c) && "নমল".includes(second))) {
      out += HAS;
    }
  }
  return out;
}

// Bangla → English letters

const ROMAN_C: Record<string, string> = {
  ক: "k", খ: "kh", গ: "g", ঘ: "gh", ঙ: "ng", চ: "ch", ছ: "ch", জ: "j", ঝ: "jh", ঞ: "n", ট: "t", ঠ: "th", ড: "d", ঢ: "dh", ণ: "n",
  ত: "t", থ: "th", দ: "d", ধ: "dh", ন: "n", প: "p", ফ: "f", ব: "b", ভ: "bh", ম: "m", য: "j", র: "r", ল: "l", শ: "sh", ষ: "sh", স: "s", হ: "h",
  [R]: "r", [RH]: "rh", [Y]: "y", ৎ: "t",
};
const ROMAN_V: Record<string, string> = { অ: "a", আ: "a", ই: "i", ঈ: "i", উ: "u", ঊ: "u", ঋ: "ri", এ: "e", ঐ: "oi", ও: "o", ঔ: "ou" };
const ROMAN_S: Record<string, string> = { "া": "a", "ি": "i", "ী": "i", "ু": "u", "ূ": "u", "ৃ": "ri", "ে": "e", "ৈ": "ai", "ো": "o", "ৌ": "ou" };

/** A Bangla word in English letters, by sound. */
export function romanize(word: string): string {
  const t = word.normalize("NFC").replace(/র্([\u0995-\u09b9])্\1/g, "র্$1").match(/[\u0995-\u09b9]\u09bc|[\s\S]/g) ?? [];
  const cons = (k: number) => ROMAN_C[t[k]] !== undefined && t[k] !== Y && t[k] !== "ৎ";
  let last = t.length - 1;
  while (last > 0 && "ংঃঁ".includes(t[last])) last--;
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    const prev = t[i - 1];
    const next = t[i + 1];
    if ((ch === "ও" || ch === "উ") && next === Y && ROMAN_S[t[i + 2]]) {
      out += "w";
      i++;
    } else if (ch === "ো" && next === Y && ROMAN_S[t[i + 2]]) {
      out += i === 1 ? "o" : "w";
      i++;
    } else if (ch === "ও" && i > 0 && ROMAN_C[next]) out += "w";
    else if (ch === Y && prev === "া" && cons(i + 1) && i + 2 < t.length) out += "i";
    else if (ch === "ই" && i === 0 && next === Y && ROMAN_S[t[2]]) {
      out += "y";
      i++;
    } else if (ch === "ই" && i === 0 && (next === "উ" || next === "ঊ")) out += "y";
    else if ((ch === "অ" || ch === "এ") && next === HAS && t[i + 2] === "য") {
      out += "a";
      i += t[i + 3] === "া" ? 3 : 2;
    } else if (ROMAN_V[ch]) out += ROMAN_V[ch];
    else if (ROMAN_S[ch]) out += ROMAN_S[ch];
    else if (ch === "ং") out += next && "কখগঘ".includes(next) ? "n" : "ng";
    else if (ch === "ঃ") out += "h";
    else if (ROMAN_C[ch]) {
      const joined = prev === HAS && i >= 2;
      const before = t[i - 2] ?? "";
      if (joined && ch === "য") out += "y";
      else if (joined && ch === "ব" && !"বমরগ".includes(before)) out = before === "শ" ? out.slice(0, -1) + "w" : out + "w";
      else if (ch === "ঙ" && next === HAS && "কখগঘ".includes(t[i + 2] ?? "-")) out += "n";
      else if (joined && ch === "ঞ" && before === "জ") out = out.slice(0, -1) + "gy";
      else if (ch === "ভ" && i > 0 && !joined) out += "v";
      else out += ROMAN_C[ch];
      if (ch === "ৎ" || ROMAN_S[next] || next === HAS) continue;
      if (next === "ও" && i === 0) {
        out += "o";
        continue;
      }
      if (i > 0 && ROMAN_V[next]) continue;
      if (i >= last) {
        if (joined && before === "ন" && ch === "ত") out += "o";
        else if (joined) out += "a";
        else if (ch === "ভ" && i === 2 && ROMAN_S[prev]) out += "o";
        continue;
      }
      if (next === Y && (i + 2 === t.length || ROMAN_C[t[i + 2]])) out += "o";
      else if (ch === Y) {
        if (i + 2 === t.length && cons(i + 1)) out += "o";
      } else {
        // The vowel between is dropped in তানভীর (Tanvir) and আকবর (Akbar).
        let drop = false;
        if (i > 0 && !joined && !(i === 1 && t[0] === "অ") && cons(i + 1)) {
          if (ROMAN_S[t[i + 2]]) drop = !(i + 3 === t.length && "ীাি".includes(t[i + 2]) && "তনণল".includes(next));
          else drop = cons(i + 2) && i + 3 === t.length;
        }
        if (!drop) out += "a";
      }
    }
  }
  return out;
}

// Matching

/** Same key for spellings of one name: Tasneem/Tasnim, Zahid/Jahid, Rakib/Raqib. */
export function spellingKey(w: string): string {
  return w
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/que$/, "k")
    .replace(/qu(?=[aeiou])|q/g, "k")
    .replace(/z/g, "j")
    .replace(/ph/g, "f")
    .replace(/bh/g, "v")
    .replace(/chh/g, "ch")
    .replace(/sh/g, "s")
    .replace(/ee|ie$/g, "i")
    .replace(/oo/g, "u")
    .replace(/aa/g, "a")
    .replace(/iya/g, "ia")
    .replace(/([^aeiou])y$/, "$1i")
    .replace(/([aeiou])y(?![aeiou])/g, "$1i")
    .replace(/(.)\1+/g, "$1");
}

type Lexicon = { exact: Map<string, string>; loose: Map<string, string>; back: Map<string, string> };
let lexicon: Lexicon | null = null;

function namesFile(): string {
  const own = process.env.QUEUE_NAMES_DIR?.trim();
  const dirs = own ? [own] : [join(process.cwd(), "assets", "names"), join(__dirname, "..", "..", "..", "assets", "names")];
  return dirs.map((d) => join(d, "en-bn.txt")).find((f) => existsSync(f)) ?? join(dirs[0], "en-bn.txt");
}

function lex(): Lexicon {
  if (lexicon) return lexicon;
  const exact = new Map(NAME_WORDS);
  try {
    // Most common first.
    for (const line of readFileSync(namesFile(), "utf8").split("\n")) {
      const [en, bn] = line.trim().split(" ");
      if (en && bn && !exact.has(en)) exact.set(en, bn.normalize("NFC"));
    }
  } catch {
    console.warn("queue voice: assets/names/en-bn.txt is missing; only the built-in names are known");
  }
  const loose = new Map<string, string>();
  const back = new Map<string, string>();
  for (const [en, bn] of exact) {
    const k = spellingKey(en);
    if (!loose.has(k)) loose.set(k, bn);
    if (!back.has(bn) && en.length > 2 && /[aeiouy]/.test(en) && !TITLES_EN[en]) back.set(bn, en);
  }
  return (lexicon = { exact, loose, back });
}

const listed = (w: string) => lex().exact.get(w) ?? (w.length > 3 ? lex().loose.get(spellingKey(w)) : undefined);

/** Endings many names share: Rakib+ul, Asad+uzzaman, Nur+jahan. */
const ENDINGS: Array<[RegExp, string]> = [
  [/u[zj]{1,2}[ao]m[ao]n$/, "ুজ্জামান"],
  [/u[zj]{1,2}[ao]m[ao]l$/, "ুজ্জামাল"],
  [/ud{1,2}(?:in|een)$/, "উদ্দিন"],
  [/ul{1,2}ah?$/, "উল্লাহ"],
  [/un{1,2}ahar$/, "ুন্নাহার"],
  [/un{1,2}es{1,2}a$/, "ুন্নেছা"],
  [/u[zj]{1,2}ahan$/, "ুজ্জাহান"],
  [/[zj]ahan$/, "জাহান"],
  [/nahar$/, "নাহার"],
  [/ch[ao]ndr[ao]$/, "চন্দ্র"],
  [/kumar$/, "কুমার"],
  [/ul$/, "ুল"],
  [/ur$/, "ুর"],
  [/us$/, "ুস"],
  [/un$/, "ুন"],
];

function compound(w: string, guess: boolean): string | undefined {
  for (const [re, tail] of ENDINGS) {
    const m = re.exec(w);
    if (!m || m.index < 3) continue;
    const head = w.slice(0, m.index);
    const bn = listed(head) ?? (guess && tail.length > 2 ? soundOut(head) : undefined);
    if (!bn) continue;
    if (!tail.startsWith("ু")) return bn + tail;
    return /[\u0995-\u09b9]$/.test(bn) ? bn + tail : `${bn}উ${tail.slice(1)}`;
  }
  return undefined;
}

/** The Bangla spelling of a known name word, or undefined. */
export function knownWord(word: string): string | undefined {
  const w = word.toLowerCase();
  return listed(w) ?? compound(w, false);
}

const TITLES_BN: Record<string, string> = {
  মো: "মোহাম্মদ", মহ: "মোহাম্মদ", মোহা: "মোহাম্মদ", মোসা: "মোসাম্মত", মোছা: "মোসাম্মত",
  ডা: "ডাক্তার", ড: "ডক্টর", প্রো: "প্রফেসর", ইঞ্জি: "ইঞ্জিনিয়ার", অ্যাড: "অ্যাডভোকেট", এড: "অ্যাডভোকেট",
};
const BARE_BN = new Set(["মো", "মোসা", "মোছা"]);

const bare = (w: string) => w.replace(/[^A-Za-z0-9\u0980-\u09ff]+$/, "").replace(/ঃ$/, "");
const marked = (w: string) => /[.:ঃ]$/.test(w);

/** Words of a name as they are read: no notes in brackets, and "Rahima B." is just "Rahima". */
function words(name: string): string[] {
  const ws = String(name || "")
    .normalize("NFC")
    .replace(/[\u200b-\u200d\ufeff'’`]/g, "")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/([.:ঃ])(?=[^\s.:ঃ])/g, "$1 ")
    .split(/[\s,_\-/\\|]+/)
    .map((w) => w.replace(/^[^A-Za-z0-9\u0980-\u09ff]+/, ""))
    .filter((w) => bare(w));
  const last = ws[ws.length - 1];
  if (ws.length > 1 && marked(last) && !TITLES_BN[bare(last)]) {
    if ([...new Intl.Segmenter("bn", { granularity: "grapheme" }).segment(bare(last))].length === 1) ws.pop();
  }
  return ws;
}

const titleBn = (w: string) => {
  const b = bare(w);
  return TITLES_BN[b] && (marked(w) || BARE_BN.has(b)) ? TITLES_BN[b] : b;
};

/** Initials: "A", "A.K.M", "AKM". */
function isInitials(b: string): boolean {
  if (!/^[A-Za-z]+$/.test(b)) return false;
  const l = b.toLowerCase();
  if (b.length === 1) return true;
  if (NAME_WORDS.has(l)) return false;
  return (b.length <= 4 && !/[aeiouy]/.test(l)) || (b.length <= 3 && b === b.toUpperCase() && !listed(l));
}

/** A name as a Bangla voice should read it. */
export function banglaName(name: string): string {
  const newborn = /^\s*(?:baby|b\/o)\s*(?:of\s+)?/i;
  if (/^\s*(?:baby\s+of|b\/o)\s+\S/i.test(name || "")) return `${banglaName(name.replace(newborn, ""))} এর বেবি`;
  return words(name)
    .map((w) => {
      const b = bare(w);
      if (isBangla(b)) return titleBn(w);
      if (/^\d+$/.test(b)) return banglaNumber(Number(b));
      const l = b.toLowerCase().replace(/[^a-z]/g, "");
      if (!l) return "";
      if (isInitials(b)) return [...l].map((c) => LETTERS_BN[c]).join(" ");
      return knownWord(l) ?? compound(l, true) ?? soundOut(l);
    })
    .filter(Boolean)
    .join(" ");
}

const TITLES_EN: Record<string, string> = {
  md: "Mohammad", mohd: "Mohammad", mst: "Mosammat", most: "Mosammat", sk: "Sheikh", dr: "Doctor", prof: "Professor",
  engr: "Engineer", engg: "Engineer", adv: "Advocate", mr: "Mister", mrs: "Missus",
};
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/** A name as an English voice should read it. */
export function englishName(name: string): string {
  return words(name)
    .map((w) => {
      const b = bare(w);
      if (isBangla(b)) {
        const full = titleBn(w).normalize("NFC");
        return cap(lex().back.get(full) ?? romanize(full));
      }
      const l = b.toLowerCase();
      if (TITLES_EN[l]) return TITLES_EN[l];
      // Capitals would be spelled out letter by letter.
      return b.length > 1 && b === b.toUpperCase() && !isInitials(b) ? cap(b) : b;
    })
    .filter(Boolean)
    .join(" ");
}

// Numbers

const UNDER_100 = (
  "শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ " +
  "বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ " +
  "চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট " +
  "ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি " +
  "আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি ঊননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই"
).split(" ");

/** 12 → বারো. Very long numbers are read digit by digit. */
export function banglaNumber(n: number): string {
  if (!Number.isInteger(n) || n < 0) return String(n);
  if (n < 100) return UNDER_100[n];
  if (n >= 100_000) return [...String(n)].map((d) => UNDER_100[Number(d)]).join(" ");
  const parts: string[] = [];
  if (n >= 1000) parts.push(`${UNDER_100[Math.floor(n / 1000)]} হাজার`);
  const h = Math.floor((n % 1000) / 100);
  if (h) parts.push(`${UNDER_100[h]}শো`);
  if (n % 100) parts.push(UNDER_100[n % 100]);
  return parts.join(" ");
}

/** Numbers inside Bangla text, in words. Times such as 7:30 are left to the voice. */
export const banglaNumbers = (text: string) =>
  text.replace(/(?<![0-9০-৯:.])[0-9০-৯]+(?![0-9০-৯]|[:.][0-9০-৯])/g, (d) => banglaNumber(Number(d.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6)))));
