/**
 * Numbers, doses and timings are read from the words that were said. The model's reading is
 * used only where these rules find nothing, and a number nobody said is never accepted.
 */
import * as B from "./bangla";
import type { Slots } from "./engine";

const f = B.fold;
const has = (t: string, ...ws: string[]) => ws.some((w) => f(t).includes(f(w)));
const starts = (w: string | undefined, ...ws: string[]) => !!w && ws.some((x) => f(w).startsWith(f(x)));

const isTimeUnit = (w?: string) => starts(w, "দিন", "সপ্তাহ", "হপ্তা", "মাস", "বছর", "ঘণ্টা", "ঘন্টা");
const isCount = (w: string, next?: string) => /(বার|বেলা)$/.test(w) || starts(next, "বার", "বেলা");
const UNITS: [RegExp, string][] = [
  [/^(চামচ|চা\s*চামচ)/, "teaspoon"], [/^ফোঁটা|^ফোটা|^ড্রপ/, "drop"], [/^পাফ/, "puff"], [/^পিস/, "piece"],
];
const unitIn = (w?: string) => (w ? UNITS.find(([re]) => re.test(w))?.[1] : undefined);
const isPiece = (w: string, next?: string) => /(টা|টি|টো)$/.test(w) || !!unitIn(next);
const isMeasure = (next?: string) => starts(next, "মিলি", "এমজি", "mg", "মিগ্রা", "মাইক্রো", "গ্রাম");
const re = (s: string) => new RegExp(s.normalize("NFC"));
const HALF: [RegExp, number][] = [[re("^(আধা|অর্ধেক|হাফ)"), 0.5], [re("^দেড়"), 1.5], [re("^আড়াই"), 2.5]];
const halfOf = (w: string) => HALF.find(([r]) => r.test(w))?.[1];
/** Doses these rules cannot write faithfully: left for the doctor to fill in. */
const UNSURE = re("এমএল|এম এল|মিলিলিটার|\\bml\\b|\\dml|ইউনিট|সোয়া|পৌনে|সাড়ে|কোয়ার্টার|চার ভাগ|সপ্তাহে|মাসে|প্রতি সপ্তাহ|প্রতি মাস|দিন পর|দিন অন্তর|ঘণ্টা|ঘন্টা|তারপর|তার পর|এরপর|বিকাল|বিকেল|সন্ধ্যা|সন্ধ্যে");

const WHEN: [RegExp, string][] = [
  [/খালি\s*পেট/, "empty_stomach"],
  [/(খাবার|খাওয়ার|খাওয়ার|নাস্তার|নাশতার)\S*\s+(\S+\s+)?আগে/, "before_food"],
  [/(খাবার|খাওয়ার|নাস্তার|নাশতার)\S*\s+(\S+\s+)?পর/, "after_food"],
  [/(খাবার|খাওয়ার)\S*\s+সাথে/, "with_food"],
  [/ভরা\s*পেট/, "after_food"],
  [/ঘুম\S*\s+আগে/, "bedtime"],
  [/প্রয়োজন|দরকার\s*হলে|দরকার\s*মতো/, "prn"],
];
const FORM: [RegExp, string][] = [
  [/ট্যাবলেট|টেবলেট/, "tab"], [/সাপোজিটরি/, "supp"], [/ক্যাপসুল/, "cap"], [/সিরাপ|সাসপেনশন/, "syrup"], [/ইনজেকশন/, "inj"],
  [/ড্রপ/, "drop"], [/ক্রিম|মলম/, "cream"], [/ইনহেলার/, "inhaler"],
];

/** What a spoken medicine order says about strength, form, dose, timing and duration. */
export function medicineOrder(text: string): Slots {
  const t = B.norm(text);
  const ws = B.words(text);
  const out: Slots = {};
  const form = FORM.find(([re]) => re.test(t))?.[1];
  if (form) out.form = form;
  const timing = WHEN.find(([re]) => re.test(t))?.[1];
  if (timing) out.timing = timing;
  const duration = B.durationIn(text);
  if (duration) out.duration = duration;
  else if (/(^| )(চলবে|চালিয়ে যান|চালিয়ে যাবে|কন্টিনিউ)( |$)/.test(t)) out.duration = "cont";

  const ascii = B.toAscii(text);
  const pattern = /(?<![\d.])([0-9])\s*[+\-]\s*([0-9])\s*[+\-]\s*([0-9])(?![\d.]|\s*[+\-]\s*\d)/.exec(ascii);
  let times = 0, each = 0, unit = "";
  let unsure = UNSURE.test(t) || (!pattern && /\d\s*[+]\s*\d/.test(ascii));
  const amount = (v: number, u?: string) => {
    if (each && each !== v) unsure = true; // "সকালে দুইটা রাতে একটা"
    if (v > 5) unsure = true;
    each ||= v;
    unit ||= u ?? "piece";
  };
  ws.forEach((w, i) => {
    const h = halfOf(w);
    if (!h) return;
    if (isTimeUnit(ws[i + 1])) unsure = true;
    else amount(h, unitIn(ws[i + 1]));
  });
  for (const x of B.numbersIn(text)) {
    const last = ws[x.end - 1], next = ws[x.end];
    if (isTimeUnit(next) && !B.perUnit(next)) continue;
    if (isCount(last, next)) {
      if (times && times !== x.n) unsure = true;
      times ||= x.n;
    } else if (isMeasure(next)) out.strength ||= String(x.n);
    else if (isPiece(last, next)) {
      // "একটা অ্যান্টাসিড" before the name only counts the medicine.
      if (x.at > 0 || unitIn(next)) amount(x.n, unitIn(next));
    } else if (!pattern && !out.strength && x.n >= 1) out.strength = String(x.n);
    else if (!pattern) unsure = true; // a number left over may be part of the dose
  }
  const dec = /(\d+\.\d+)\s*(মিলি|mg)/.exec(ascii);
  if (dec) out.strength = dec[1];

  const a = String(each || 1);
  const m = ws.some((w) => starts(w, "সকাল")), n = ws.some((w) => starts(w, "দুপুর")), e = ws.some((w) => starts(w, "রাত"));
  const named = [m, n, e].filter(Boolean).length;
  if (named && times && times !== named) unsure = true;
  if (times && (times < 2 || times > 4) && !named && !(times === 1 && timing === "bedtime")) unsure = true;
  if (unsure) out.unsure = "yes";
  else if (pattern) { out.dose = `${pattern[1]}+${pattern[2]}+${pattern[3]}`; out.unit = "said"; }
  else if (named) out.dose = [m, n, e].map((on) => (on ? a : "0")).join("+");
  else if (times === 2) out.dose = `${a}+0+${a}`;
  else if (times === 3) out.dose = `${a}+${a}+${a}`;
  else if (times === 4) out.dose = `${a}+${a}+${a}+${a}`;
  else if (timing === "bedtime") out.dose = `0+0+${a}`;
  if (out.dose && unit && !out.unit) out.unit = unit;
  return out;
}

/**
 * The dose to put on the pad. "দিনে তিনবার" means one each only for tablets and capsules;
 * for anything else the amount must have been said in that form's own unit.
 */
export function doseFor(form: string, text: string, dose: string): { dose: string; blank: boolean } {
  const o = medicineOrder(text);
  if (o.unsure) return { dose: "", blank: true };
  if (!dose) return { dose: "", blank: false };
  const f = form.trim().toLowerCase();
  const u = o.unit ?? "";
  const fits = /tab|cap/.test(f) && !f.includes("rotacap") ? ["", "piece", "said"].includes(u)
    : /^(syr|susp)/.test(f) ? u === "teaspoon"
    : f.includes("drop") ? u === "drop"
    : f.includes("inhal") ? u === "puff"
    : /^(cream|oint)/.test(f) ? !u
    : false;
  return fits ? { dose, blank: false } : { dose: "", blank: true };
}

/** Fields the rules above settle, so the model is asked only for the rest. */
export const RULED = new Set(["strength", "form", "dose", "timing", "duration", "period", "minutes", "serial", "bp", "pulse", "amount", "age", "unassigned", "page"]);

const said = (text: string) => B.numbersIn(text).map((x) => x.n);

function serialIn(text: string): number | null {
  const ws = B.words(text);
  for (const x of B.numbersIn(text)) {
    if (starts(ws[x.end], "নম্বর", "নাম্বার", "নং") || starts(ws[x.at - 1], "সিরিয়াল", "টোকেন")) return x.n;
  }
  return null;
}

function amountIn(text: string): number | null {
  const ws = B.words(text);
  const all = B.numbersIn(text);
  const money = all.find((x) => starts(ws[x.end], "টাকা") || ws[x.end - 1].endsWith("টাকা"));
  if (money) return money.n;
  const rest = all.filter((x) => x.n !== serialIn(text) && x.n >= 50);
  return rest.length === 1 ? rest[0].n : null;
}

/** The model's fields, corrected by the words said. */
export function ground(code: string, fields: string[], text: string, model: Slots, pad?: B.PadHint): Slots {
  const out: Slots = {};
  for (const k of fields) if (model[k] && !/^(null|none|n\/a|unknown|undefined|-)$/i.test(model[k])) out[k] = model[k];
  const set = (k: string, v: string | number | null | undefined) => {
    if (!fields.includes(k)) return;
    if (v === null || v === undefined || v === "") delete out[k];
    else out[k] = String(v);
  };
  const ns = said(text);
  const t = B.norm(text);
  for (const k of ["patient", "person"]) {
    if (!out[k]) continue;
    const ws = B.words(text);
    const kept = B.words(out[k]).filter((n) => ws.some((w) => f(w).startsWith(f(n)) || B.likeness(f(w), f(n)) >= 0.6));
    set(k, kept.join(" "));
  }
  for (const k of ["medicine", "test"]) if (out[k] && !/[a-z\u0980-\u09ff]/i.test(out[k])) set(k, null);

  if (code === "add_medicine") {
    const o = medicineOrder(text);
    for (const k of RULED) set(k, o[k]);
    return out;
  }
  if (code === "add_rx_item") {
    const got = B.rxAddIn(text, pad);
    if (got) {
      set("section", got.section);
      if (got.text) set("text", got.text);
      if (got.history) set("history", got.history);
      if (got.meal) set("meal", got.meal);
    }
    return out;
  }
  if (code === "remove_rx_item") {
    const got = B.rxRemoveIn(text, pad);
    if (got) {
      if (got.section) set("section", got.section);
      if (got.text) set("text", got.text);
      if (got.last) set("last", "yes");
    }
    return out;
  }
  if (code === "edit_rx_item") {
    const got = B.rxEditIn(text, pad);
    if (got) {
      if (got.section) set("section", got.section);
      if (got.text) set("text", got.text);
      if (got.next) set("next", got.next);
    }
    return out;
  }
  set("period", B.periodIn(text));
  set("serial", serialIn(text));
  set("amount", amountIn(text));
  if (fields.includes("page")) set("page", B.pageIn(text)?.id ?? null);
  if (fields.includes("kind") && !out.kind) set("kind", B.visitTypeIn(text) || null);
  if (fields.includes("nameBn") && !out.nameBn) set("nameBn", B.spokenNameIn(text) || null);
  if (code === "pause_queue") {
    const note = B.announceIn(text);
    if (note) {
      set("kind", note.kind);
      set("text", note.text);
    }
  }
  if (fields.includes("chamber") && !out.chamber) set("chamber", B.chamberNameIn(text) || null);
  if (fields.includes("query") && !out.query) {
    const drop = new Set("লাইব্রেরি লাইব্রেরিতে খোঁজো খুঁজে খুঁজো সার্চ করো দাও দেখাও".split(" ").map(B.fold));
    const q = B.words(text).filter((w) => !drop.has(B.fold(w))).join(" ");
    set("query", q || null);
  }
  set("unassigned", has(t, "চেম্বার") && has(t, "নেই", "নাই", "হয়নি", "হয় নি") ? "yes" : null);
  if (fields.includes("age")) {
    const ws = B.words(text);
    const all = B.numbersIn(text).filter((x) => x.n <= 120);
    const hit = all.find((x) => starts(ws[x.at - 1], "বয়স") || starts(ws[x.end], "বছর")) ?? (all.length === 1 ? all[0] : undefined);
    set("age", hit?.n);
  }
  if (fields.includes("minutes")) {
    const ws = B.words(text);
    const all = B.numbersIn(text);
    const min = all.find((x) => starts(ws[x.end], "মিনিট"));
    const hr = all.find((x) => starts(ws[x.end], "ঘণ্টা", "ঘন্টা"));
    set("minutes", min?.n ?? (hr ? hr.n * 60 : /আধা?\s*ঘ[ণ্ন]/.test(t) ? 30 : /দেড়\s*ঘ/.test(t) ? 90 : null));
  }
  if (fields.includes("bp")) {
    const ws = B.words(text);
    const all = B.numbersIn(text).filter((x) => !starts(ws[x.end], "নম্বর", "নাম্বার"));
    const pulseAt = ws.findIndex((w) => starts(w, "পালস", "নাড়ি", "নাড়ী", "পাল্স"));
    const bpAt = ws.findIndex((w) => starts(w, "প্রেশার", "প্রেসার", "প্রেশা", "বিপি", "রক্তচাপ", "প্রেসা"));
    let pulse: number | null = null, pair = all;
    if (pulseAt >= 0) {
      const after = all.find((x) => x.at > pulseAt && (bpAt < pulseAt || x.at < bpAt));
      if (after) {
        pulse = after.n;
        pair = all.filter((x) => x !== after);
      }
    }
    set("bp", pair.length >= 2 ? B.bpOf(`${pair[0].n} ${pair[1].n}`) : null);
    set("pulse", pulse);
  }
  if (fields.includes("phone")) {
    const d = B.toAscii(out.phone ?? "").replace(/\D/g, "");
    const heard = ns.join("");
    if (!d || !heard.includes(d.replace(/^0/, "").slice(-4))) set("phone", B.phoneOf(text));
  }
  if (fields.includes("time") && !/(টায়|টায়|টার|বাজে|ঘটিকা|:\d)/.test(text.normalize("NFC"))) set("time", null);
  if (fields.includes("date")) {
    const d = B.dateIn(text, "2000-01-05");
    // Without any word about a day, the model's date is a guess.
    if (!d && !ns.length && !has(t, "কাল", "পরশু", "বার", "সপ্তাহ", "মাস", "তারিখ", "দিন", "আগামী", "সামনের")) set("date", null);
  }
  return out;
}

/** The fields worth asking the model for. */
export function toAsk(fields: string[], text: string, today: string): string[] {
  return fields.filter((k) => {
    if (RULED.has(k)) return false;
    if (k === "date") return !B.dateIn(text, today) && (said(text).length > 0 || has(text, "কাল", "পরশু", "বার", "সপ্তাহ", "মাস", "তারিখ", "দিন", "আগামী", "সামনের"));
    if (k === "time") return /(টায়|টার|বাজে|ঘটিকা|:\d)/.test(text.normalize("NFC"));
    if (k === "phone") return said(text).join("").length >= 3;
    return true;
  });
}
