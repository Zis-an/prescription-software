/** What each voice command does, and the Bangla sentence that answers it. */
import { clinicDay, isoDay } from "../appointments/follow-up";
import { englishName, isBangla, romanize } from "../queue/bangla-names";
import * as B from "./bangla";
import type { VoiceRole } from "./commands";
import { ApiError, type Api, type Json, type Slots } from "./engine";
import { doseFor } from "./grounding";

export type Person = { id: string; name: string; nameBn?: string | null; ageYears?: number | null; phone?: string | null };
export type Med = { id: string; brand: string; generic: string; strength: string; form: string };
export type Plan = { code: string; data: Record<string, Json> };
export type ClientAction =
  /** `blank`: a dose was said that could not be written faithfully, so the doctor fills it in. */
  | { type: "add_medicine"; med: Med; dose: string; timing: string; duration: string; blank?: boolean }
  | { type: "add_rx_item"; section: string; text: string; texts?: string[]; history?: string; meal?: string }
  | { type: "remove_rx_item"; section?: string; text?: string; last?: boolean }
  | { type: "edit_rx_item"; section?: string; text: string; next: string }
  | { type: "sign_print"; patientId: string }
  | { type: "open_page"; path: string; chamberId?: string }
  | { type: "switch_chamber"; chamberId: string }
  | { type: "open_rx"; patientId: string }
  | { type: "open_screen"; screenKey: string };

export type Outcome =
  | { kind: "say"; reply: string; items?: string[]; patient?: Person; changed?: boolean; client?: ClientAction; ok?: boolean }
  | { kind: "ask"; field: string; reply: string }
  | { kind: "choose"; field: string; reply: string; options: { label: string; value: string; name?: string }[] }
  | { kind: "confirm"; reply: string; plan: Plan; patient?: Person };

export type Ctx = {
  api: Api;
  role: VoiceRole;
  user: { id: string; clinicId: string | null; specialty?: string | null };
  today: string;
  text: string;
  chamberId: string | null;
  /** The patient open on screen, else the one last talked about. */
  focus: string | null;
  editor: boolean;
  pad?: B.PadHint;
  slots: Slots;
  /** Choices already made in this exchange: patient id, medicine id. */
  picked: Record<string, string>;
  patients: () => Promise<Person[]>;
  patient: (id: string) => Promise<Person | null>;
  brands: () => Promise<string[]>;
  habit: (key: string) => Promise<string | null>;
};

class Stop {
  constructor(readonly out: Outcome) {}
}
const say = (reply: string, more: Partial<Extract<Outcome, { kind: "say" }>> = {}): Outcome => ({ kind: "say", reply, ...more });
const fail = (reply: string): never => {
  throw new Stop(say(reply, { ok: false }));
};
const ask = (field: string, reply: string): never => {
  throw new Stop({ kind: "ask", field, reply });
};
const confirm = (code: string, reply: string, data: Record<string, Json>, patient?: Person): Outcome => ({ kind: "confirm", reply, plan: { code, data }, patient });

const q = encodeURIComponent;
const n = B.bn;
const who = B.sayName;
const dayOf = (v: string) => (v.length === 10 ? v : clinicDay(new Date(v)));
const ORD = ["এক", "দুই", "তিন", "চার", "পাঁচ"];

function choose(field: string, lead: string, options: { label: string; value: string; name?: string; spoken?: string }[]): never {
  const list = options.slice(0, 5);
  const spoken = list.map((o, i) => `${ORD[i]}, ${o.spoken ?? o.label}`).join("। ");
  throw new Stop({ kind: "choose", field, reply: list.length === 1 ? `${lead} ${list[0].spoken ?? list[0].label}। এটাই কি?` : `${lead} ${spoken}। কোনটি?`, options: list.map(({ label, value, name }) => ({ label, value, name })) });
}

function choosePerson(list: Person[], field = "patient"): never {
  return choose(field, list.length === 1 ? "কাছাকাছি নামে একজনকে পেয়েছি।" : `${n(list.length)} জনকে পেয়েছি।`, list.map((p) => {
    const tail = (p.phone || "").replace(/\D/g, "").slice(-3);
    const extra = [p.ageYears != null ? `${n(p.ageYears)} বছর` : "", tail ? `ফোনের শেষে ${[...tail].map(n).join(" ")}` : ""].filter(Boolean).join(", ");
    return { label: [p.name, extra].filter(Boolean).join(" · "), spoken: [who(p), extra].filter(Boolean).join(", "), value: p.id, name: p.name };
  }));
}

async function chamber(c: Ctx): Promise<string> {
  if (c.chamberId) return c.chamberId;
  const list: Json[] = await c.api("GET", "/chambers");
  if (!list.length) fail("আপনার কোনো চেম্বার ঠিক করা নেই।");
  return (c.chamberId = list[0].id);
}
/** In a chamber several doctors share, which one an assistant means. Null when there is nothing to choose. */
async function doctorOf(c: Ctx, chamberId: string, forFee: boolean): Promise<{ id: string; name: string } | null> {
  if (c.role !== "assistant") return null;
  const s = await c.api("GET", `/visit-fees/settings?chamberId=${q(chamberId)}`).catch((e) => {
    if (e instanceof ApiError && !forFee) return {};
    throw e;
  });
  let list: { doctorId: string; doctorName: string; manager: string }[] = s?.doctors ?? [];
  if (list.length < 2) return null;
  if (forFee) {
    list = list.filter((d) => d.manager === "ASSISTANT");
    if (!list.length) fail("এই চেম্বারে ভিজিটের টাকা ডাক্তার নিজে নেন।");
  }
  const d = list.find((x) => x.doctorId === c.picked.doctor) ?? (list.length === 1 ? list[0] : null);
  if (d) return { id: d.doctorId, name: d.doctorName };
  return choose("doctor", "কোন ডাক্তারের জন্য?", list.map((x) => ({ label: x.doctorName, spoken: who({ name: x.doctorName }), value: x.doctorId, name: x.doctorName })));
}

const board = async (c: Ctx): Promise<Json> => c.api("GET", `/queue/board?chamberId=${q(await chamber(c))}`);

/** Admins without a chosen chamber hear about all of them. */
async function boards(c: Ctx): Promise<{ name: string; rows: Json[] }[]> {
  if (c.role !== "admin" || c.chamberId) return [{ name: "", rows: (await board(c)).rows }];
  const list: Json[] = (await c.api("GET", "/chambers")).filter((x: Json) => x.isActive !== false).slice(0, 20);
  return Promise.all(list.map(async (x) => ({ name: x.name as string, rows: (await c.api("GET", `/queue?chamberId=${q(x.id)}`)) as Json[] })));
}
const waiting = (rows: Json[]) => rows.filter((r) => r.status === "waiting");
const inRoom = (rows: Json[]) => rows.find((r) => r.status === "current") ?? null;

async function focusOf(c: Ctx): Promise<Person | null> {
  if (c.focus) {
    const p = await c.patient(c.focus);
    if (p) return p;
  }
  if (c.role === "admin") return null;
  try {
    return inRoom((await board(c)).rows)?.patient ?? null;
  } catch {
    return null;
  }
}

const heardName = (c: Ctx) => B.fullName(B.cleanName(c.slots.patient), c.text);

async function findPatient(c: Ctx, opts: { useFocus?: boolean } = { useFocus: true }): Promise<Person> {
  if (c.picked.patient) return (await c.patient(c.picked.patient)) ?? fail("রোগীকে আর পাওয়া যাচ্ছে না।");
  const name = heardName(c);
  if (!name) {
    const p = opts.useFocus ? await focusOf(c) : null;
    return p ?? ask("patient", "কোন রোগীর কথা বলছেন? নামটা বলুন।");
  }
  // Today's queue first: that is usually who is meant.
  if (c.role !== "admin" && opts.useFocus) {
    const rows: Json[] = await board(c).then((b) => b.rows, () => []);
    const near = B.matchNames(name, rows.map((r) => r.patient as Person), (p) => p);
    if (near.length === 1 && B.nameScore(name, near[0]) >= 0.85) return near[0];
  }
  const hits = B.matchNames(name, await c.patients(), (p) => p);
  if (!hits.length) fail(`${name} নামে কোনো রোগী পাইনি।`);
  return hits.length === 1 && B.nameScore(name, hits[0]) >= B.SURE_NAME ? hits[0] : choosePerson(hits);
}

/** A row of today's queue, by serial, by name, or the patient in focus. */
function pickRow<T>(c: Ctx, rows: T[], of: (r: T) => { serial: number; patient: Person; status: string }): T {
  if (c.picked.patient) return rows.find((r) => of(r).patient.id === c.picked.patient) ?? fail("এই রোগী আজকের সিরিয়ালে নেই।");
  const serial = B.intOf(c.slots.serial, 1, 9999);
  if (serial) return rows.find((r) => of(r).serial === serial) ?? fail(`আজ ${n(serial)} নম্বর সিরিয়াল নেই।`);
  const name = heardName(c);
  if (name) {
    const hits = B.matchNames(name, rows, (r) => of(r).patient);
    if (!hits.length) fail(`${name} নামে কেউ আজকের সিরিয়ালে নেই।`);
    return hits.length === 1 && B.nameScore(name, of(hits[0]).patient) >= B.SURE_NAME ? hits[0] : choosePerson(hits.map((r) => of(r).patient));
  }
  const f = (c.focus && rows.find((r) => of(r).patient.id === c.focus)) || rows.find((r) => of(r).status === "current");
  return f ?? ask("patient", "কোন রোগী? নাম বা সিরিয়াল নম্বর বলুন।");
}

/** Today's queue row for a named or numbered call. `empty`: return null instead of asking. */
function queueRow(c: Ctx, rows: Json[], empty = false): Json | null {
  const live = rows.filter((r: Json) => r.status !== "skipped");
  if (empty && !c.picked.patient && !B.intOf(c.slots.serial, 1, 9999) && !heardName(c)) return null;
  return pickRow<Json>(c, live, (r) => r);
}

function dateSlot(c: Ctx): string | null {
  return (c.picked.date && isoDay(c.picked.date)) || B.dateIn(c.text, c.today) || isoDay(B.toAscii(c.slots.date ?? ""));
}
const periodSlot = (c: Ctx) => B.periodIn(c.text) ?? (["day", "week", "month", "year"].includes(c.slots.period) ? c.slots.period : "day");

const medName = (m: { brand: string; strength?: string | null }) => (m.strength && m.brand.includes(m.strength) ? m.brand : [m.brand, m.strength].filter(Boolean).join(" "));
function lineText(l: Json): string {
  const sig = [l.dose, l.frequency].filter((x, i, a) => x && a.indexOf(x) === i).map((x: string) => B.doseBn(x));
  return [medName(l), ...sig, B.durationBn(l.duration || "")].filter(Boolean).join(", ");
}

const LAB_ALIAS: [RegExp, RegExp][] = [
  [/glucose|sugar|fbs|rbs|diabetes/i, /glucose|sugar|fbs|rbs|ogtt|2habf|hba1c/i],
  [/h(a)?emoglobin|^hb$/i, /h(a)?emoglobin|^hb\b/i],
  [/cholesterol|lipid/i, /cholesterol|lipid|ldl|hdl|triglyceride/i],
  [/thyroid|tsh/i, /tsh|thyroid|ft4|t4|t3/i],
  [/kidney|creatinine/i, /creatinine|urea|egfr/i],
  [/liver|sgpt|alt/i, /sgpt|alt|sgot|ast|bilirubin/i],
  [/pressure|^bp$/i, /pressure|\bbp\b/i],
];

const AUDIT_BN: [RegExp, string][] = [
  [/login|sign.?in/i, "লগইন করেছেন"], [/logout/i, "লগআউট করেছেন"], [/\.sign$/i, "প্রেসক্রিপশনে সই করেছেন"], [/collect/i, "ভিজিটের টাকা নিয়েছেন"],
  [/void/i, "রসিদ বাতিল করেছেন"], [/day_close/i, "দিনের হিসাব বন্ধ করেছেন"], [/visit_fee\.manager/, "ভিজিটের টাকা কে নেবেন তা বদলেছেন"],
  [/doctorItem/, "নিজের সংরক্ষিত তালিকা হালনাগাদ করেছেন"], [/dgda/, "ওষুধের তালিকা হালনাগাদ করেছেন"], [/ranking/, "ওষুধের ক্রম বদলেছেন"],
  [/sync\.queue/, "সিরিয়াল হালনাগাদ করেছেন"], [/share/, "প্রেসক্রিপশন পাঠিয়েছেন"], [/presence/, "সহকারীর উপস্থিতি বদলেছেন"],
  [/subscription/, "সাবস্ক্রিপশন সংক্রান্ত কাজ করেছেন"], [/rename/, "ক্লিনিকের নাম বদলেছেন"], [/conflict/, "অমিল রেকর্ড ঠিক করেছেন"], [/create|add|register/i, "নতুন কিছু যোগ করেছেন"],
  [/delete|remove/i, "কিছু মুছেছেন"], [/lock|deactivat/i, "একটি অ্যাকাউন্ট বন্ধ করেছেন"], [/update|edit|change|save|set/i, "পরিবর্তন করেছেন"],
];
const ENTITY_BN: Record<string, string> = { User: "ব্যবহারকারীর তথ্য", Chamber: "চেম্বারের তথ্য", Patient: "রোগীর তথ্য", Prescription: "প্রেসক্রিপশন", OrgSetting: "সেটিংস" };
function auditBn(a: Json): string {
  const actor = a.actor?.fullName ? who({ name: a.actor.fullName }) : "সিস্টেম";
  const verb = AUDIT_BN.find(([re]) => re.test(a.action))?.[1] ?? "একটি কাজ করেছেন";
  const what = ENTITY_BN[a.entityType];
  return `${actor} ${what && /পরিবর্তন|যোগ|মুছে/.test(verb) ? `${what} নিয়ে ` : ""}${verb}`;
}

const FORMS: Record<string, RegExp> = { supp: /supp/i, tab: /tab/i, cap: /cap/i, syrup: /syr|susp|solution|liquid/i, inj: /inj|infusion/i, drop: /drop/i, cream: /cream|oint|gel/i, inhaler: /inhal|rotacap|puff/i };

async function findMedicine(c: Ctx): Promise<Med> {
  const heard = (c.slots.medicine || "").trim();
  if (!heard) ask("medicine", "কোন ওষুধ লিখব?");
  const search = async (s: string): Promise<Med[]> => {
    const rows: Json[] = await c.api("GET", `/medicines/search?q=${q(s)}&limit=40${c.user.specialty ? `&discipline=${q(c.user.specialty)}` : ""}`);
    return rows.map((m) => ({ id: String(m.id), brand: String(m.brand || ""), generic: String(m.generic || ""), strength: String(m.strength || ""), form: String(m.form || "") }));
  };
  const lower = heard.toLowerCase();
  let hits = isBangla(heard) ? [] : await search(heard);
  let exact = hits.filter((m) => m.brand.toLowerCase() === lower);
  let sure = exact.length > 0;
  if (!exact.length) {
    const generic = hits.filter((m) => m.generic.toLowerCase() === lower);
    if (generic.length) exact = generic;
    else {
      // Spelled by ear: look for the closest brand names.
      const ranked = (await c.brands()).map((b) => ({ b, s: B.drugScore(lower, b.toLowerCase()) })).filter((x) => x.s >= 0.62).sort((a, b) => b.s - a.s).slice(0, 4);
      if (!ranked.length && !hits.length) fail("এই নামে ওষুধ পাইনি। আরেকবার বলবেন?");
      if (ranked.length) {
        const close = ranked.filter((x) => x.s >= ranked[0].s - 0.06);
        const found = await Promise.all(close.map(async (x) => (await search(x.b)).filter((m) => m.brand.toLowerCase() === x.b.toLowerCase())));
        exact = found.flat();
        sure = close.length === 1 && ranked[0].s >= 0.8;
      } else exact = hits;
      if (!exact.length) fail("এই নামে ওষুধ পাইনি। আরেকবার বলবেন?");
      hits = exact;
    }
  }
  if (c.picked.medicine) return exact.find((m) => m.id === c.picked.medicine) ?? fail("ওষুধটি আর পাওয়া যাচ্ছে না।");

  let list = exact;
  const form = FORMS[c.slots.form];
  if (form && list.some((m) => form.test(m.form))) list = list.filter((m) => form.test(m.form));
  const strength = /(\d+(?:\.\d+)?)/.exec(B.toAscii(c.slots.strength ?? ""))?.[1];
  if (strength) {
    const same = list.filter((m) => (m.strength.match(/\d+(?:\.\d+)?/g) ?? [])[0] === strength);
    if (same.length) list = same;
    else sure = false;
  }
  const seen = new Set<string>();
  list = list.filter((m) => {
    const k = `${m.brand}|${m.strength}|${m.form}`.toLowerCase();
    return !seen.has(k) && !!seen.add(k);
  });
  if (!strength && list.length > 1) {
    const usual = list.find((m) => m.id === c.picked.usual);
    if (usual && sure) return usual;
  }
  if (list.length === 1 && sure) return list[0];
  const lead = strength && !list.some((m) => m.strength.includes(strength)) ? `${n(strength)} মাত্রার ওষুধ পাইনি। কাছাকাছি আছে:` : "কয়েকটি ওষুধ পেয়েছি।";
  const twin = (m: Med) => list.some((o) => o !== m && medName(o) === medName(m));
  return choose("medicine", list.length === 1 && !strength ? "এই ওষুধটি পেয়েছি।" : lead, list.map((m) => ({ label: [medName(m), m.form].filter(Boolean).join(" · "), spoken: twin(m) ? `${medName(m)} ${formBn(m.form)}` : medName(m), value: m.id, name: m.brand })));
}
const FORM_BN: [RegExp, string][] = [[/tab/i, "ট্যাবলেট"], [/cap/i, "ক্যাপসুল"], [/supp/i, "সাপোজিটরি"], [/syr/i, "সিরাপ"], [/susp/i, "সাসপেনশন"], [/drop/i, "ড্রপ"], [/inj/i, "ইনজেকশন"], [/infusion/i, "স্যালাইন"], [/cream/i, "ক্রিম"], [/oint/i, "মলম"], [/gel/i, "জেল"]];
const formBn = (f: string) => FORM_BN.find(([re]) => re.test(f))?.[1] ?? f;

type Handler = (c: Ctx) => Promise<Outcome>;

const HANDLERS: Record<string, Handler> = {
  async count_waiting(c) {
    const all = await boards(c);
    const total = all.reduce((s, b) => s + waiting(b.rows).length, 0);
    if (!total) return say("এখন আর কেউ অপেক্ষা করছেন না।");
    return say(`এখনো ${n(total)} জন রোগী অপেক্ষা করছেন।`, { items: all.length > 1 ? all.filter((b) => waiting(b.rows).length).map((b) => `${b.name}: ${n(waiting(b.rows).length)}`) : undefined });
  },

  async next_patient(c) {
    const next = (await boards(c)).map((b) => ({ b, r: waiting(b.rows)[0] })).filter((x) => x.r);
    if (!next.length) return say("এরপর আর কোনো রোগী নেই।");
    if (next.length > 1) return say(next.slice(0, 3).map((x) => `${x.b.name}: ${n(x.r.serial)} নম্বর, ${who(x.r.patient)}`).join("। ") + "।");
    return say(`এরপর ${n(next[0].r.serial)} নম্বর, ${who(next[0].r.patient)}।`);
  },

  async call_next(c) {
    const b = await board(c);
    if (b.pause) return say("এখন বিরতি চলছে। আগে বিরতি শেষ করুন।", { ok: false });
    const next = waiting(b.rows)[0];
    if (!next) return say("ডাকার মতো আর কোনো রোগী নেই।");
    const now = inRoom(b.rows);
    const data = { chamberId: c.chamberId, id: next.id, currentId: now?.id ?? null };
    // Calling the next one ends the visit of whoever is inside.
    if (now) return confirm("call_next", `${B.of(who(now.patient))} ভিজিট শেষ করে ${n(next.serial)} নম্বর, ${B.to(who(next.patient))} ডাকব?`, data);
    return RUN.call_next(c, data);
  },

  async pause_queue(c) {
    const id = await chamber(c);
    const minutes = B.intOf(c.slots.minutes, 1, 240);
    if (c.slots.minutes && !minutes && B.intOf(c.slots.minutes, 241, 100000)) return say("বিরতি সর্বোচ্চ চার ঘণ্টা দেওয়া যায়।", { ok: false });
    const note = B.announceIn(c.text);
    const text = note?.text || c.slots.text || (minutes ? `The doctor will be back in ${minutes} minutes.` : "The doctor will be back shortly.");
    const textBn = note?.textBn || (note?.kind === "own" ? "" : minutes ? `ডাক্তার ${n(minutes)} মিনিটের মধ্যে ফিরবেন।` : "ডাক্তার কিছুক্ষণের মধ্যে ফিরবেন।");
    await c.api("POST", "/queue/pause", { chamberId: id, text, textBn, minutes, speak: true });
    const show = c.slots.show === "yes" || (/স্ক্রিন/.test(B.norm(c.text)) && /দেখা|খোল|চালা/.test(B.norm(c.text)));
    const screen = show ? await c.api("GET", `/queue/setup?chamberId=${q(id)}`).catch(() => null) : null;
    const client = screen?.screenKey ? { type: "open_screen" as const, screenKey: String(screen.screenKey) } : undefined;
    const opened = client ? " স্ক্রিনে দেখাচ্ছি।" : "";
    if (note?.kind === "prayer") return say((minutes ? `নামাজের বিরতি চলছে, ${n(minutes)} মিনিট।` : "নামাজের বিরতি চলছে।") + opened, { changed: true, client });
    if (note?.kind === "emergency") return say("জরুরি রোগীর কথা স্ক্রিনে জানানো হয়েছে।" + opened, { changed: true, client });
    if (note?.kind === "late") return say("দেরির কথা স্ক্রিনে জানানো হয়েছে।" + opened, { changed: true, client });
    if (note?.kind === "own") return say("ঘোষণা স্ক্রিনে দেখানো হয়েছে।" + opened, { changed: true, client });
    return say((minutes ? `ঠিক আছে, ${n(minutes)} মিনিটের বিরতি চলছে।` : "ঠিক আছে, আপনি না বলা পর্যন্ত বিরতি চলবে।") + opened, { changed: true, client });
  },

  async resume_queue(c) {
    const b = await board(c);
    if (!b.pause) return say("এখন কোনো বিরতি চলছে না। সিরিয়াল চালু আছে।");
    await c.api("POST", "/queue/resume", { chamberId: await chamber(c) });
    const prayer = /নামাজ|Prayer break/i.test(`${b.pause.textBn ?? ""} ${b.pause.text ?? ""}`);
    return say(prayer ? "নামাজের বিরতি বন্ধ। সিরিয়াল আবার চলছে।" : "বিরতি শেষ। সিরিয়াল আবার চলছে।", { changed: true });
  },

  async find_patient(c) {
    let p: Person | null = null;
    const digits = B.toAscii(c.slots.phone ?? "").replace(/\D/g, "");
    if (!c.picked.patient && digits.length >= 3 && !heardName(c)) {
      const phone = B.phoneOf(digits);
      if (phone || digits.length > 6) {
        // Patient search lists only a doctor's own patients. A serial today, or
        // an open draft, can still be opened, so look among those too.
        let found: Person[] = [];
        try {
          found = ((await c.api("GET", `/patients?q=${q(phone ?? digits)}&take=5`)) as { items?: Person[] }).items ?? [];
        } catch {
          found = [];
        }
        if (!found.length) {
          const want = phone ?? digits;
          found = (await c.patients()).filter((person) => {
            const n = B.phoneOf(person.phone);
            const raw = B.toAscii(person.phone ?? "").replace(/\D/g, "");
            return (phone && n === phone) || raw.endsWith(want) || raw.includes(want);
          }).slice(0, 5);
        }
        if (found.length > 1) choosePerson(found);
        p = found[0] ?? null;
      } else p = await c.api("GET", `/patients/by-code/P${digits}`).catch(() => null);
      if (!p) return say("এই নম্বরে কোনো রোগী পাইনি।", { ok: false });
    }
    p ??= await findPatient(c, { useFocus: false });
    return say(`পেয়েছি। ${who(p)}${p.ageYears != null ? `, বয়স ${n(p.ageYears)} বছর` : ""}।`, {
      patient: p, items: [[p.name, p.ageYears != null ? `${p.ageYears}y` : "", p.phone].filter(Boolean).join(" · ")],
    });
  },

  async list_appointments(c) {
    const day = dateSlot(c) ?? c.today;
    const scope = c.role === "assistant" ? `&chamberId=${q(await chamber(c))}` : "";
    const list: Json[] = await c.api("GET", `/appointments?date=${day}${scope}`);
    const when = B.dayBn(day, c.today);
    if (!list.length) return say(`${when} কোনো অ্যাপয়েন্টমেন্ট নেই।`);
    const f = list[0];
    const first = [f.time ? B.timeBn(f.time) : "", who(f.patient)].filter(Boolean).join(", ");
    return say(list.length === 1 ? `${when} একটি অ্যাপয়েন্টমেন্ট আছে। ${first}।` : `${when} ${n(list.length)}টি অ্যাপয়েন্টমেন্ট আছে। প্রথমটি ${first}।`, {
      items: list.slice(0, 15).map((a) => [a.time, a.patient.name].filter(Boolean).join(" · ")),
    });
  },

  async patient_history(c) {
    const p = await findPatient(c);
    const chart = await c.api("GET", `/patients/${p.id}/chart`);
    const rx: Json | undefined = chart.prescriptions.find((r: Json) => r.status === "SIGNED") ?? chart.prescriptions[0];
    const visit: Json | undefined = chart.visits.find((v: Json) => v.visitDate < c.today);
    const allergies: string[] = chart.patient.allergies ?? [];
    const conditions: string[] = chart.patient.conditions ?? [];
    if (!rx && !visit && !allergies.length && !conditions.length) return say("এই রোগীর আগের কোনো ইতিহাস নেই।", { patient: p });
    const parts: string[] = [];
    if (rx) {
      parts.push(`${who(p)} শেষ এসেছিলেন ${B.dateBn(dayOf(rx.signedAt || rx.createdAt), c.today)}।`);
      if (rx.diagnosis) parts.push(`তখন রোগ ছিল ${rx.diagnosis}।`);
      else if (rx.chiefComplaint) parts.push(`তখন সমস্যা ছিল ${rx.chiefComplaint}।`);
    } else if (visit) parts.push(`${who(p)} শেষ এসেছিলেন ${B.dateBn(visit.visitDate, c.today)}।`);
    if (conditions.length) parts.push(`দীর্ঘমেয়াদি রোগ: ${B.listBn(conditions, 3)}।`);
    parts.push(allergies.length ? `অ্যালার্জি: ${B.listBn(allergies, 3)}।` : "কোনো অ্যালার্জি লেখা নেই।");
    return say(parts.join(" "), { patient: p, items: chart.prescriptions.slice(0, 5).map((r: Json) => [dayOf(r.signedAt || r.createdAt), r.diagnosis || r.chiefComplaint].filter(Boolean).join(" · ")) });
  },

  async last_prescription(c) {
    const p = await findPatient(c);
    const list: Json[] = await c.api("GET", `/prescriptions?patientId=${p.id}&take=5`);
    const rx = list.find((r) => r.status === "SIGNED") ?? list[0];
    if (!rx) return say("এই রোগীর আগের কোনো প্রেসক্রিপশন নেই।", { patient: p });
    const lines: string[] = rx.lines.map(lineText);
    const when = B.dateBn(dayOf(rx.signedAt || rx.createdAt), c.today);
    if (!lines.length) return say(`${when} তারিখের প্রেসক্রিপশনে কোনো ওষুধ ছিল না।`, { patient: p });
    const more = lines.length > 5 ? ` আরও ${n(lines.length - 5)}টি ওষুধ পর্দায় দেখুন।` : "";
    return say(`${when} আপনি দিয়েছিলেন: ${lines.slice(0, 5).join("। ")}।${more}`, { patient: p, items: lines });
  },

  async lab_results(c) {
    const p = await findPatient(c);
    let labs: Json[] = await c.api("GET", `/patients/${p.id}/labs?take=50`);
    if (!labs.length) return say("এই রোগীর কোনো পরীক্ষার রিপোর্ট নেই।", { patient: p });
    const test = (c.slots.test || "").trim();
    if (test) {
      const alias = LAB_ALIAS.find(([re]) => re.test(test))?.[1];
      const t = test.toLowerCase();
      const hit = labs.filter((l) => {
        const name = `${l.name} ${l.code ?? ""}`.toLowerCase();
        return name.includes(t) || t.includes(String(l.name).toLowerCase()) || (alias ? alias.test(l.name) : B.drugScore(t, name) > 0.8);
      });
      if (!hit.length) return say(`${B.of(who(p))} ${test} রিপোর্ট পাইনি।`, { patient: p, ok: false });
      labs = hit.slice(0, 1);
    }
    const day = dayOf(labs[0].observedAt);
    const same = labs.filter((l) => dayOf(l.observedAt) === day);
    const show = (l: Json) => `${l.name} ${l.value}${l.unit ? ` ${l.unit}` : ""}`;
    return say(`${B.dateBn(day, c.today)} তারিখের রিপোর্ট: ${same.slice(0, 4).map(show).join(", ")}।`, { patient: p, items: same.map(show) });
  },

  async add_rx_item(c) {
    if (!c.slots.section) ask("section", "কোন সেকশনে যোগ করব? যেমন অ্যাডভাইস, চিফ কমপ্লেইন বা হিস্টরি।");
    const texts = (c.slots.text || "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (!texts.length) ask("text", "কী যোগ করব?");
    const title = B.rxSectionTitle(c.slots.section, c.pad);
    const line = texts[0];
    return say(texts.length > 1 ? `${title} এ ${B.bn(texts.length)}টি লাইন যোগ করেছি।` : `${title} এ যোগ করেছি।`, {
      client: {
        type: "add_rx_item",
        section: c.slots.section,
        text: line,
        ...(texts.length > 1 ? { texts } : {}),
        ...(c.slots.history ? { history: c.slots.history } : {}),
        ...(c.slots.meal ? { meal: c.slots.meal } : {}),
      },
    });
  },

  async remove_rx_item(c) {
    const last = c.slots.last === "yes";
    const line = (c.slots.text || "").trim();
    if (!last && !line && !c.slots.section) ask("text", "কোন লাইন সরাব?");
    const title = c.slots.section ? B.rxSectionTitle(c.slots.section, c.pad) : "";
    const reply = last ? "শেষে যে লাইন যোগ হয়েছিল, সেটা সরিয়েছি।" : line ? `${line} সরিয়েছি।` : `${title} এর লাইন সরিয়েছি।`;
    return say(reply, {
      client: {
        type: "remove_rx_item",
        ...(c.slots.section ? { section: c.slots.section } : {}),
        ...(line ? { text: line } : {}),
        ...(last ? { last: true } : {}),
      },
    });
  },

  async edit_rx_item(c) {
    const old = (c.slots.text || "").trim();
    const next = (c.slots.next || "").trim();
    if (!old) ask("text", "কোন লাইন বদলাব?");
    if (!next) ask("next", "নতুন করে কী লিখব?");
    return say("লাইনটি বদলেছি।", {
      client: { type: "edit_rx_item", text: old, next, ...(c.slots.section ? { section: c.slots.section } : {}) },
    });
  },

  async add_medicine(c) {
    if (c.slots.medicine) c.picked.usual = (await c.habit(`med:${c.slots.medicine.toLowerCase()}`)) ?? "";
    const med = await findMedicine(c);
    const { dose, blank } = doseFor(med.form, c.text, B.doseOf(c.slots.dose) ?? "");
    const duration = B.durationOf(c.slots.duration) ?? "";
    const timing = B.TIMING_BN[c.slots.timing] ? c.slots.timing : "";
    const said = [medName(med), B.doseBn(dose), B.TIMING_BN[timing], B.durationBn(duration)].filter(Boolean).join(", ");
    return say(`${said} যোগ করেছি।${blank ? " ডোজটা পর্দায় নিজে লিখে দিন।" : ""}`, { client: { type: "add_medicine", med, dose, timing, duration, ...(blank ? { blank } : {}) } });
  },

  async sign_print(c) {
    if (!c.editor || !c.focus) {
      const p = c.focus ? await c.patient(c.focus) : await focusOf(c);
      if (p) return say(`${who(p)} এর প্রেসক্রিপশনের পাতা খুলছি। খোলা হলে আবার সাইন করতে বলুন।`, { ok: false, patient: p, client: { type: "open_rx", patientId: p.id } });
      return say("আগে রোগীর প্রেসক্রিপশনটি খুলুন।", { ok: false });
    }
    const p = await c.patient(c.focus);
    return confirm("sign_print", `${p ? `${B.of(who(p))} ` : ""}প্রেসক্রিপশনটি সাইন করে প্রিন্ট করব?`, { patientId: c.focus });
  },

  async period_report(c) {
    const unit = periodSlot(c);
    if (unit === "year") return say("রোগীর হিসাব এখন দিন, সপ্তাহ বা মাস ধরে বলতে পারি।", { ok: false });
    const { now } = await c.api("GET", `/reports/basic?unit=${unit}`);
    if (!now.patients && !now.prescriptions) return say(`${B.PERIOD_BN[unit]} এখনো কোনো রোগী দেখা হয়নি।`);
    return say(`${B.PERIOD_BN[unit]} আপনি ${n(now.patients)} জন রোগী দেখেছেন, প্রেসক্রিপশন ${n(now.prescriptions)}টি।${now.newPatients ? ` নতুন রোগী এসেছেন ${n(now.newPatients)} জন।` : ""}`);
  },

  async income_report(c) {
    const unit = periodSlot(c);
    const r = await c.api("GET", `/visit-fees/income?period=${unit}`);
    return say(r.feeTotalBdt ? `${B.PERIOD_BN[unit]} মোট আয় ${n(r.feeTotalBdt)} টাকা।` : `${B.PERIOD_BN[unit]} এখনো কোনো আয় জমা হয়নি।`);
  },

  async register_patient(c) {
    const name = heardName(c);
    if (!name) ask("patient", "নতুন রোগীর নাম কী?");
    const age = B.intOf(c.slots.age, 0, 120);
    if (age === null) ask("age", `${B.of(name)} বয়স কত?`);
    const phone = B.phoneOf(c.slots.phone);
    const id = c.role === "assistant" ? await chamber(c) : c.chamberId;
    const twin = (await c.patients()).find((p) => (phone && B.phoneOf(p.phone) === phone) || B.nameScore(name, p) >= 0.97);
    const data = { name: isBangla(name) ? englishName(name) : name.replace(/\b\w/g, (x) => x.toUpperCase()), ...(isBangla(name) ? { nameBn: name } : {}), ageYears: age, ...(phone ? { phone } : {}), ...(id ? { chamberId: id } : {}) };
    return confirm("register_patient", `${twin ? "এই নামে বা নম্বরে একজন রোগী আগে থেকেই আছেন। তবুও " : ""}${name}, বয়স ${n(age!)} বছর। নতুন রোগী হিসেবে যোগ করব?`, { ...data, spoken: name });
  },

  async give_serial(c) {
    const b = await board(c);
    const p = await findPatient(c, { useFocus: !heardName(c) });
    const there = b.rows.find((r: Json) => r.patientId === p.id && ["waiting", "current"].includes(r.status));
    if (there) return say(`${who(p)} আজকের সিরিয়ালে আছেন, নম্বর ${n(there.serial)}।`, { patient: p });
    return confirm("give_serial", `${B.to(who(p))} আজকের সিরিয়ালে যোগ করব?`, { chamberId: c.chamberId, patientId: p.id, spoken: who(p) }, p);
  },

  async record_vitals(c) {
    const b = await board(c);
    const row = pickRow<Json>(c, b.rows.filter((r: Json) => r.status !== "skipped"), (r) => r);
    const bp = B.bpOf(c.slots.bp);
    const pulse = B.intOf(c.slots.pulse, 30, 250);
    if (!bp && !pulse) ask("vitals", "প্রেশার বা পালস কত?");
    const what = [bp ? `প্রেশার ${n(bp)}` : "", pulse ? `পালস ${n(pulse)}` : ""].filter(Boolean).join(", ");
    return confirm("record_vitals", `${B.of(who(row.patient))} ${what}। লিখে রাখব?`, { chamberId: c.chamberId, id: row.id, bp, pulse }, row.patient);
  },

  async collect_fee(c) {
    const id = await chamber(c);
    const doctor = await doctorOf(c, id, true);
    const desk = await c.api("GET", `/visit-fees/desk?chamberId=${q(id)}${doctor ? `&doctorId=${q(doctor.id)}` : ""}`);
    if (desk.dayClosed) return say("আজকের হিসাব বন্ধ হয়ে গেছে।", { ok: false });
    if (!desk.canCollect) return say(desk.manager === "DOCTOR" ? "এই চেম্বারে ভিজিটের টাকা ডাক্তার নিজে নেন।" : "এই চেম্বারে ভিজিটের টাকা সহকারী নেন।", { ok: false });
    const row = pickRow<Json>(c, desk.queue.filter((r: Json) => r.status !== "skipped"), (r) => r);
    const name = who(row.patient);
    if (row.paid) return say(`${B.of(name)} ভিজিটের টাকা আগেই জমা হয়েছে।`, { patient: row.patient });
    let amount = B.intOf(c.slots.amount, 1, 1_000_000);
    if (!amount && !row.feeBdt) amount = ask("amount", "কত টাকা নেব?");
    const fee: number = row.feeBdt || amount!;
    const given = amount ?? fee;
    if (given < fee) return say(`${B.of(name)} ভিজিট ফি ${n(fee)} টাকা। এর চেয়ে কম টাকা এখানে নেওয়া যাবে না।`, { ok: false, patient: row.patient });
    const back = given - fee;
    return confirm("collect_fee", `${B.of(name)} কাছ থেকে ${doctor ? `${B.of(who({ name: doctor.name }))} ভিজিটের ` : ""}${n(given)} টাকা জমা নেব?${back ? ` ফি ${n(fee)} টাকা, ফেরত দিতে হবে ${n(back)} টাকা।` : ""}`,
      { chamberId: id, queueItemId: row.queueItemId, doctorId: desk.doctorId, feeBdt: fee, tenderedBdt: given }, row.patient);
  },

  async book_appointment(c) {
    const id = await chamber(c);
    const p = await findPatient(c);
    const missing = [!p.phone?.trim() && "মোবাইল নম্বর", p.ageYears == null && "বয়স"].filter(Boolean);
    if (missing.length) return say(`অ্যাপয়েন্টমেন্টের আগে ${B.of(who(p))} ${missing.join(" ও ")} যোগ করুন।`, { ok: false, patient: p });
    const day = dateSlot(c);
    if (!day) return ask("date", "কোন দিনের অ্যাপয়েন্টমেন্ট দেব?");
    const ahead = B.daysBetween(c.today, day);
    if (ahead < 0 || ahead > 730) return ask("date", "আজ বা সামনের কোনো দিন বলুন।");
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(c.slots.time ?? "") ? c.slots.time : "";
    const when = `${B.weekdayBn(day)}, ${B.dateBn(day, c.today)}${time ? `, ${B.timeBn(time)}` : ""}`;
    const doctor = await doctorOf(c, id, false);
    return confirm("book_appointment", `${B.of(who(p))} অ্যাপয়েন্টমেন্ট ${doctor ? `${B.of(who({ name: doctor.name }))} কাছে ` : ""}${when} রাখব?`, { patientId: p.id, chamberId: id, ...(doctor ? { doctorId: doctor.id } : {}), date: day, ...(time ? { time } : {}), when }, p);
  },

  async clinic_overview(c) {
    const s = await c.api("GET", "/ops/summary");
    const k = s.counts;
    return say(`আজ ক্লিনিকে ${n(k.signedRxToday)}টি প্রেসক্রিপশন হয়েছে। ${n(k.activeUsers)} জন ব্যবহারকারী আর ${n(k.chambers)}টি চেম্বার আছে। ${s.db ? "সিস্টেম ঠিকমতো চলছে।" : "ডাটাবেসে সমস্যা হচ্ছে।"}`);
  },

  async staff_list(c) {
    const t = c.text;
    const doc = /ডাক্তার|ডক্টর|চিকিৎসক/.test(t), asst = /সহকারী|(অ্যা|এ|অ|আ)সিস/.test(t);
    const role = doc !== asst ? (doc ? "doctor" : "assistant") : doc ? "all" : c.slots.role || "all";
    const loose = c.slots.unassigned === "yes" || /চেম্বার/.test(t) && /নেই|নাই|হয়নি|হয় নি/.test(t);
    const get = async (r: string) => c.api("GET", `/users?role=${r}&status=active&take=100`);
    const lists = await Promise.all((role === "doctor" ? ["DOCTOR"] : role === "assistant" ? ["ASSISTANT"] : ["DOCTOR", "ASSISTANT"]).map(get));
    let people: Json[] = lists.flatMap((l) => l.items);
    const label = role === "doctor" ? "ডাক্তার" : role === "assistant" ? "সহকারী" : "কর্মী";
    let total = lists.reduce((s, l) => s + (l.total ?? l.items.length), 0);
    if (loose) {
      people = people.filter((u) => !u.chambers?.length);
      total = people.length;
      if (!total) return say(`সব ${B.of(label)} চেম্বার ঠিক করা আছে।`);
    }
    if (!total) return say(`কোনো ${label} পাইনি।`);
    const names = people.map((u) => who({ name: u.fullName }));
    const list = names.slice(0, 5).join(", ") + (total > 5 ? ` এবং আরও ${n(total - 5)} জন` : "");
    return say(loose ? `${n(total)} জনের চেম্বার ঠিক করা নেই: ${list}।` : `ক্লিনিকে ${n(total)} জন ${label} আছেন: ${list}।`, { items: people.slice(0, 30).map((u) => u.fullName) });
  },

  async recent_activity(c) {
    const person = B.cleanName(c.slots.person);
    let items: Json[] = (await c.api("GET", `/audit?take=${person ? 100 : 10}`)).items;
    if (person) {
      const actors = [...new Map(items.filter((a) => a.actor).map((a) => [a.actor.id, a.actor])).values()];
      const hit = B.matchNames(person, actors, (a) => ({ name: a.fullName }), 1)[0];
      items = hit ? items.filter((a) => a.actor?.id === hit.id) : [];
      if (!items.length) return say(`${B.of(person)} সাম্প্রতিক কোনো কাজ পাইনি।`, { ok: false });
    }
    if (!items.length) return say("সাম্প্রতিক কোনো কাজের রেকর্ড নেই।");
    return say(`শেষ কাজগুলো হলো: ${items.slice(0, 3).map(auditBn).join("। ")}।`, {
      items: items.slice(0, 10).map((a) => `${new Date(a.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · ${a.actor?.fullName ?? "System"} · ${a.action}`),
    });
  },

  async open_page(c) {
    const page = B.pageById(c.slots.page) ?? B.pageIn(c.text);
    if (!page) ask("page", "কোন পাতা খুলব? যেমন অ্যাকাউন্ট, চেম্বার, সিরিয়াল।");
    return say(`${page!.title} খুলছি।`, { client: { type: "open_page", path: page!.path } });
  },

  async list_chambers(c) {
    const list: Json[] = await c.api("GET", "/chambers");
    if (!list.length) return say("আপনার কোনো চেম্বার নেই।");
    return say(list.length === 1 ? `একটি চেম্বার আছে: ${list[0].name}।` : `${n(list.length)}টি চেম্বার আছে: ${list.map((x) => x.name).join(", ")}।`, {
      items: list.map((x) => x.name),
      client: { type: "open_page", path: "/chambers" },
    });
  },

  async switch_chamber(c) {
    const list: Json[] = (await c.api("GET", "/chambers")).filter((x: Json) => x.isActive !== false);
    if (!list.length) fail("আপনার কোনো চেম্বার নেই।");
    const want = c.picked.chamber || B.cleanName(c.slots.chamber) || B.chamberNameIn(c.text);
    let hit = c.picked.chamber ? list.find((x) => x.id === c.picked.chamber) : undefined;
    if (!hit && want) {
      const found = B.matchNames(want, list, (x) => ({ name: String(x.name) }), 1);
      hit = found[0];
      if (!hit) {
        const loose = list.filter((x) => B.fold(B.norm(String(x.name))).includes(B.fold(B.norm(want))) || B.likeness(B.fold(B.norm(want)), B.fold(B.norm(String(x.name)))) >= 0.7);
        if (loose.length === 1) hit = loose[0];
        else if (loose.length > 1) choose("chamber", "কোন চেম্বার?", loose.map((x) => ({ label: x.name, value: x.id, name: x.name })));
      }
    }
    if (!hit && list.length === 1) hit = list[0];
    if (!hit) choose("chamber", "কোন চেম্বারে যাব?", list.map((x) => ({ label: x.name, value: x.id, name: x.name })));
    if (c.chamberId === hit!.id) return say(`এখন ${B.chamberSaid(hit!.name)} খোলা আছে।`, { client: { type: "switch_chamber", chamberId: hit!.id } });
    return say(`${B.chamberSaid(hit!.name)} খুলছি।`, { client: { type: "switch_chamber", chamberId: hit!.id }, changed: true });
  },

  async add_chamber(c) {
    const name = B.cleanName(c.slots.chamber) || B.chamberNameIn(c.text);
    if (!name) ask("chamber", "নতুন চেম্বারের নাম কী?");
    const fee = B.intOf(c.slots.amount, 0, 1_000_000);
    const data = { name, ...(fee != null ? { feeBdt: fee } : {}) };
    return confirm("add_chamber", `${name} নামে${fee != null ? `, ফি ${n(fee)} টাকা` : ""} নতুন চেম্বার যোগ করব?`, data);
  },

  async open_patient(c) {
    const p = await findPatient(c, { useFocus: false });
    return say(`${who(p)} এর পাতা খুলছি।`, { patient: p, client: { type: "open_page", path: `/patients/${p.id}` } });
  },

  async list_my_assistants(c) {
    const list: Json[] = (await c.api("GET", "/users?role=ASSISTANT&status=all&take=50")).items ?? [];
    if (!list.length) return say("আপনার কোনো সহকারী নেই।", { client: { type: "open_page", path: "/assistants" } });
    const names = list.slice(0, 8).map((u) => who({ name: u.fullName }));
    return say(`${n(list.length)} জন সহকারী আছেন: ${names.join(", ")}${list.length > 8 ? " এবং আরও" : ""}।`, {
      items: list.map((u) => u.fullName),
      client: { type: "open_page", path: "/assistants" },
    });
  },

  async current_chamber(c) {
    const list: Json[] = await c.api("GET", "/chambers");
    const hit = list.find((x) => x.id === c.chamberId) ?? list[0];
    if (!hit) return say("এখন কোনো চেম্বার খোলা নেই।", { ok: false });
    return say(`এখন ${B.chamberSaid(hit.name)} খোলা আছে।`);
  },

  async list_waiting(c) {
    const rows = waiting((await board(c)).rows);
    if (!rows.length) return say("এখন আর কেউ অপেক্ষা করছেন না।", { client: { type: "open_page", path: "/queue" } });
    const line = rows.slice(0, 8).map((r) => `${n(r.serial)} নম্বর ${who(r.patient)}`).join(", ");
    return say(`অপেক্ষা করছেন: ${line}।`, { items: rows.slice(0, 20).map((r) => `${r.serial} · ${r.patient.name}`), client: { type: "open_page", path: "/queue" } });
  },

  async unpaid_today(c) {
    const desk = await c.api("GET", `/visit-fees/desk?chamberId=${q(await chamber(c))}`);
    const due = (desk.queue ?? []).filter((r: Json) => !r.paid && r.status !== "skipped");
    if (!due.length) return say("আজকের কারো ভিজিটের টাকা বাকি নেই।", { client: { type: "open_page", path: "/accounts" } });
    return say(`টাকা বাকি আছে: ${due.slice(0, 8).map((r: Json) => `${n(r.serial)} নম্বর ${who(r.patient)}`).join(", ")}।`, {
      items: due.map((r: Json) => `${r.serial} · ${r.patient.name}`),
      client: { type: "open_page", path: "/accounts" },
    });
  },

  async today_followups(c) {
    const list: Json[] = await c.api("GET", `/appointments?date=${c.today}`);
    const due = list.filter((a) => a.visitType === "followup" || a.status === "followup");
    const show = due.length ? due : list;
    if (!show.length) return say("আজ কোনো ফলোআপ নেই।", { client: { type: "open_page", path: "/appointments" } });
    const label = due.length ? "ফলোআপ" : "অ্যাপয়েন্টমেন্ট";
    return say(`আজ ${n(show.length)}টি ${label}: ${show.slice(0, 6).map((a) => who(a.patient)).join(", ")}।`, {
      items: show.slice(0, 15).map((a) => a.patient.name),
      client: { type: "open_page", path: "/appointments" },
    });
  },

  async search_library(c) {
    const query = (c.slots.query || "").trim();
    if (!query) return say("লাইব্রেরি খুলছি।", { client: { type: "open_page", path: "/library" } });
    const search = query.split(/\s+/).map((w) => (isBangla(w) ? romanize(w) : w)).join(" ").trim() || query;
    const raw = await c.api("GET", `/library?q=${q(search)}&take=8`);
    const list: Json[] = Array.isArray(raw) ? raw : raw.items ?? [];
    const path = `/library?q=${q(search)}`;
    if (!list.length) return say(`লাইব্রেরিতে ${query} পাইনি।`, { ok: false, client: { type: "open_page", path } });
    return say(`লাইব্রেরিতে পেয়েছি: ${list.slice(0, 4).map((x) => x.title).join(", ")}।`, {
      items: list.map((x) => x.title),
      client: { type: "open_page", path },
    });
  },

  async call_patient(c) {
    const b = await board(c);
    if (b.pause) return say("এখন বিরতি চলছে। আগে বিরতি শেষ করুন।", { ok: false });
    const row = queueRow(c, b.rows);
    if (!row) return say("এই রোগী আজকের সিরিয়ালে নেই।", { ok: false });
    if (row.status === "done") return say(`${who(row.patient)} এর ভিজিট শেষ হয়ে গেছে।`, { ok: false });
    if (row.status === "current") {
      const r = await c.api("POST", "/queue/call", { chamberId: c.chamberId, id: row.id, currentId: row.id });
      return say(`${n(r.serial)} নম্বর, ${B.to(who(r.patient))} আবার ডাকা হয়েছে।`, { changed: true, patient: r.patient });
    }
    const now = inRoom(b.rows);
    const data = { chamberId: c.chamberId, id: row.id, currentId: now?.id ?? null };
    if (now && now.id !== row.id) return confirm("call_patient", `${B.of(who(now.patient))} ভিজিট শেষ করে ${n(row.serial)} নম্বর, ${B.to(who(row.patient))} ডাকব?`, data);
    return RUN.call_patient(c, data);
  },

  async finish_visit(c) {
    const b = await board(c);
    const now = inRoom(b.rows);
    if (!now) return say("এখন ভেতরে কোনো রোগী নেই।", { ok: false });
    return confirm("finish_visit", `${B.of(who(now.patient))} ভিজিট শেষ করব?`, { id: now.id, spoken: who(now.patient) });
  },

  async mark_not_here(c) {
    const b = await board(c);
    const live = b.rows.filter((r: Json) => r.status === "waiting" || r.status === "current");
    const named = !!(c.picked.patient || B.intOf(c.slots.serial, 1, 9999) || heardName(c));
    const row = named ? queueRow(c, live, true) : live.find((r: Json) => r.status === "current") ?? live.find((r: Json) => r.patient.id === c.focus) ?? null;
    if (!row) return say("কোন রোগী আসেননি, নাম বা সিরিয়াল বলুন।", { ok: false });
    return confirm("mark_not_here", `${n(row.serial)} নম্বর, ${B.to(who(row.patient))} আসেননি বলে রাখব?`, { id: row.id, spoken: who(row.patient) });
  },

  async open_rx(c) {
    const p = c.slots.patient || c.picked.patient ? await findPatient(c) : (await focusOf(c)) ?? (await findPatient(c));
    return say(`${who(p)} এর প্রেসক্রিপশনের পাতা খুলছি।`, { patient: p, client: { type: "open_rx", patientId: p.id } });
  },

  async now_seeing(c) {
    const now = inRoom((await board(c)).rows);
    if (!now) return say("এখন ভেতরে কোনো রোগী নেই।", { client: { type: "open_page", path: "/queue" } });
    return say(`এখন দেখছেন ${n(now.serial)} নম্বর, ${who(now.patient)}।`, { patient: now.patient, client: { type: "open_page", path: "/queue" } });
  },

  async call_again(c) {
    const b = await board(c);
    if (b.pause) return say("এখন বিরতি চলছে। আগে বিরতি শেষ করুন।", { ok: false });
    const now = inRoom(b.rows);
    if (!now) return say("এখন ভেতরে কোনো রোগী নেই।", { ok: false });
    if (c.slots.patient || c.slots.serial || c.picked.patient) {
      const row = queueRow(c, b.rows);
      if (row && row.id !== now.id) return say(`${who(row.patient)} এখন ভেতরে নেই।`, { ok: false, patient: row.patient });
    }
    const r = await c.api("POST", "/queue/call", { chamberId: c.chamberId, id: now.id, currentId: now.id });
    return say(`${n(r.serial)} নম্বর, ${B.to(who(r.patient))} আবার ডাকা হয়েছে।`, { changed: true, patient: r.patient });
  },

  async put_back(c) {
    const past = (await board(c)).rows.filter((r: Json) => r.status === "done" || r.status === "skipped");
    if (!past.length) return say("ফিরিয়ে আনার মতো কেউ নেই।", { ok: false });
    const row = pickRow<Json>(c, past, (r) => r);
    return confirm("put_back", `${n(row.serial)} নম্বর, ${B.to(who(row.patient))} আবার লাইনের সামনে আনব?`, { id: row.id, spoken: who(row.patient) }, row.patient);
  },

  async move_queue(c) {
    const b = await board(c);
    const wait = waiting(b.rows);
    const row = queueRow(c, wait, true);
    if (!row) return say("কাকে সামনে আনব, নাম বা সিরিয়াল বলুন।", { ok: false });
    const booked = (b.booked ?? []) as Json[];
    const items = [`q:${row.id}`, ...wait.filter((r: Json) => r.id !== row.id).map((r: Json) => `q:${r.id}`), ...booked.map((x: Json) => `a:${x.id}`)];
    await c.api("POST", "/queue/order", { chamberId: await chamber(c), items });
    return say(`${n(row.serial)} নম্বর, ${B.to(who(row.patient))} লাইনের সামনে এনেছি।`, { changed: true, patient: row.patient });
  },

  async set_visit_type(c) {
    const kind = c.slots.kind || B.visitTypeIn(c.text);
    if (!kind) ask("kind", "ভিজিট কি নতুন, ফলোআপ, না রিপোর্ট?");
    const live = (await board(c)).rows.filter((r: Json) => r.status === "waiting" || r.status === "current");
    const row = queueRow(c, live);
    if (!row) return say("এই রোগী আজকের সিরিয়ালে নেই।", { ok: false });
    await c.api("PATCH", `/queue/${row.id}`, { visitType: kind });
    const label = kind === "followup" ? "ফলোআপ" : kind === "report" ? "রিপোর্ট" : "নতুন রোগী";
    return say(`${who(row.patient)} এখন ${label}।`, { changed: true, patient: row.patient });
  },

  async set_pronunciation(c) {
    const live = (await board(c)).rows.filter((r: Json) => r.status !== "skipped");
    const row = queueRow(c, live);
    if (!row) return say("এই রোগী আজকের সিরিয়ালে নেই।", { ok: false });
    let nameBn = (c.slots.nameBn || B.spokenNameIn(c.text)).trim();
    if (!nameBn) ask("nameBn", `${B.of(who(row.patient))} নাম বাংলায় কীভাবে ডাকব?`);
    if (!isBangla(nameBn) || /[A-Za-z]/.test(nameBn)) {
      const heard = await c.api("GET", `/queue/${row.id}/name?spell=${q(nameBn)}`);
      nameBn = String(heard.suggested || "").trim();
    }
    if (!nameBn) return say("বাংলায় নামটা আরেকবার বলুন।", { ok: false });
    await c.api("PUT", `/queue/${row.id}/name`, { nameBn });
    return say(`${who(row.patient)} কে ${nameBn} বলে ডাকা হবে।`, { changed: true, patient: row.patient });
  },

  async open_live_screen(c) {
    if (c.slots.close === "yes" || /বন্ধ|সরাও|সরিয়ে/.test(B.norm(c.text))) {
      return say("ওয়েটিং স্ক্রিন কথায় বন্ধ করা যায় না। পর্দা থেকে বন্ধ করুন।", { ok: false });
    }
    const setup = await c.api("GET", `/queue/setup?chamberId=${q(await chamber(c))}`);
    if (!setup?.screenKey) return say("ওয়েটিং স্ক্রিনের লিংক পাইনি।", { ok: false });
    return say("ওয়েটিং স্ক্রিন খুলছি।", { client: { type: "open_screen", screenKey: setup.screenKey } });
  },

  async add_queue_patient(c) {
    const id = await chamber(c);
    const desk = await c.api("GET", `/chambers/desk-status?chamberId=${q(id)}`);
    if (!desk?.doctorDoesOwnIntake) return say("সহকারী আজ রোগী নিচ্ছেন। লাইনে যোগ করা সহকারীর কাজ।", { ok: false });
    const kind = c.slots.kind || B.visitTypeIn(c.text) || undefined;
    const name = heardName(c);
    if (!name) ask("patient", "কাকে লাইনে যোগ করব? নাম বলুন।");
    const known = B.matchNames(name!, await c.patients(), (p) => p);
    const sure = known.length === 1 && B.nameScore(name!, known[0]) >= B.SURE_NAME ? known[0] : null;
    if (sure) {
      const there = (await board(c)).rows.find((r: Json) => r.patientId === sure.id && ["waiting", "current"].includes(r.status));
      if (there) return say(`${who(sure)} আজকের সিরিয়ালে আছেন, নম্বর ${n(there.serial)}।`, { patient: sure });
      return confirm("add_queue_patient", `${B.to(who(sure))} আজকের সিরিয়ালে যোগ করব?`, { chamberId: id, patientId: sure.id, spoken: who(sure), ...(kind ? { visitType: kind } : {}) }, sure);
    }
    if (known.length > 1) choosePerson(known);
    const age = B.intOf(c.slots.age, 0, 120);
    if (age === null) ask("age", `${B.of(name!)} বয়স কত?`);
    const phone = B.phoneOf(c.slots.phone);
    const data = { name: isBangla(name!) ? englishName(name!) : name!.replace(/\b\w/g, (x) => x.toUpperCase()), ...(isBangla(name!) ? { nameBn: name } : {}), ageYears: age, ...(phone ? { phone } : {}), chamberId: id };
    return confirm("add_queue_patient", `${name}, বয়স ${n(age!)} বছর। নতুন রোগী হিসেবে লাইনে যোগ করব?`, { ...data, spoken: name, ...(kind ? { visitType: kind } : {}) });
  },

  async list_print_profiles(c) {
    const raw = await c.api("GET", "/print-profiles");
    const list: Json[] = Array.isArray(raw) ? raw : raw.items ?? [];
    if (!list.length) return say("কোনো প্রিন্ট প্রোফাইল নেই।", { client: { type: "open_page", path: "/print-profiles" } });
    return say(`${n(list.length)}টি প্রিন্ট প্রোফাইল আছে: ${list.slice(0, 6).map((x) => x.name).join(", ")}।`, {
      items: list.map((x) => x.name),
      client: { type: "open_page", path: "/print-profiles" },
    });
  },

  async subscription_status(c) {
    if (!c.user.clinicId) return say("এই অ্যাকাউন্টের সাথে কোনো ক্লিনিক যুক্ত নেই।", { ok: false });
    const s = (await c.api("GET", "/billing/me")).subscription;
    if (!s) return say("আপনার ক্লিনিকে কোনো সাবস্ক্রিপশন নেই।");
    const plan = s.plan?.name ?? "";
    const end = s.currentPeriodEnd ? B.dateBn(dayOf(s.currentPeriodEnd), c.today) : "";
    if (s.status === "ACTIVE") return say(`আপনার ${plan} প্যাকেজ চলছে${end ? `, মেয়াদ ${end} পর্যন্ত` : ""}।`);
    if (s.status === "PAST_DUE") return say(`আপনার ${plan} প্যাকেজের বিল বাকি আছে।`);
    if (s.status === "PENDING") return say(`আপনার ${plan} প্যাকেজ এখনো চালু হয়নি।`);
    return say(`আপনার ${plan} প্যাকেজ বাতিল হয়েছে।`);
  },
};

const RUN: Record<string, (c: Pick<Ctx, "api">, d: Record<string, Json>) => Promise<Outcome>> = {
  async call_next(c, d) {
    const r = await c.api("POST", "/queue/call", d);
    return say(`${n(r.serial)} নম্বর, ${B.to(who(r.patient))} ডাকা হয়েছে।`, { changed: true, patient: r.patient });
  },
  async sign_print(_c, d) {
    return say("সাইন হয়েছে, প্রিন্ট হচ্ছে।", { client: { type: "sign_print", patientId: d.patientId } });
  },
  async register_patient(c, { spoken, ...d }) {
    const p = await c.api("POST", "/patients", d);
    return say(`${B.to(spoken)} নতুন রোগী হিসেবে যোগ করা হয়েছে।`, { changed: true, patient: p });
  },
  async give_serial(c, { spoken, ...d }) {
    const r = await c.api("POST", "/queue", d);
    return say(`${B.of(spoken)} সিরিয়াল নম্বর ${n(r.serial)}।`, { changed: true, patient: r.patient });
  },
  async record_vitals(c, d) {
    // The route replaces all vitals, so the others are carried over.
    const rows: Json[] = await c.api("GET", `/queue?chamberId=${q(d.chamberId)}`);
    const row = rows.find((r) => r.id === d.id);
    if (!row) return say("এই রোগী আর আজকের সিরিয়ালে নেই।", { ok: false });
    const vitalsJson = { ...(row.vitalsJson ?? {}), ...(d.bp ? { bp: d.bp } : {}), ...(d.pulse ? { pulse: String(d.pulse) } : {}) };
    await c.api("PATCH", `/queue/${d.id}`, { vitalsJson });
    return say("লিখে রেখেছি।", { changed: true, patient: row.patient });
  },
  async collect_fee(c, d) {
    await c.api("POST", "/visit-fees/collect", d);
    return say(`${n(d.feeBdt)} টাকা জমা হয়েছে।`, { changed: true });
  },
  async book_appointment(c, { when, ...d }) {
    await c.api("POST", "/appointments", d);
    return say(`${when} অ্যাপয়েন্টমেন্ট দেওয়া হয়েছে।`, { changed: true });
  },
  async add_chamber(c, d) {
    const created = await c.api("POST", "/chambers", d);
    return say(`${B.chamberSaid(created.name)} যোগ হয়েছে।`, { changed: true, client: { type: "open_page", path: "/chambers", chamberId: created.id } });
  },
  async call_patient(c, d) {
    const r = await c.api("POST", "/queue/call", d);
    return say(`${n(r.serial)} নম্বর, ${B.to(who(r.patient))} ডাকা হয়েছে।`, { changed: true, patient: r.patient });
  },
  async finish_visit(c, d) {
    await c.api("PATCH", `/queue/${d.id}`, { status: "done" });
    return say(`${d.spoken} এর ভিজিট শেষ।`, { changed: true });
  },
  async mark_not_here(c, d) {
    await c.api("PATCH", `/queue/${d.id}`, { status: "skipped" });
    return say(`${d.spoken} কে আসেননি বলে রাখা হয়েছে।`, { changed: true });
  },
  async put_back(c, d) {
    await c.api("PATCH", `/queue/${d.id}`, { status: "waiting" });
    return say(`${d.spoken} আবার লাইনের সামনে আছেন।`, { changed: true });
  },
  async add_queue_patient(c, { spoken, visitType, patientId, ...d }) {
    const id = String(patientId || (await c.api("POST", "/patients", d)).id);
    const r = await c.api("POST", "/queue", { chamberId: d.chamberId, patientId: id, ...(visitType ? { visitType } : {}) });
    return say(`${B.of(spoken)} সিরিয়াল নম্বর ${n(r.serial)}।`, { changed: true, patient: r.patient });
  },
};

const ERRORS: [RegExp, string][] = [
  [/locked/i, "এই সুবিধাটি আপনার জন্য বন্ধ রাখা আছে।"],
  [/already has an appointment/i, "ওই দিন এই রোগীর অ্যাপয়েন্টমেন্ট আগেই দেওয়া আছে।"],
  [/already on today's queue/i, "এই রোগী আগেই আজকের সিরিয়ালে আছেন।"],
  [/already collected/i, "ভিজিটের টাকা আগেই জমা হয়েছে।"],
  [/queue has just changed|no longer waiting/i, "এর মধ্যে সিরিয়াল বদলে গেছে। আরেকবার বলুন।"],
  [/paused/i, "এখন বিরতি চলছে। আগে বিরতি শেষ করুন।"],
  [/Choose a doctor|Pick which doctor/i, "এই চেম্বারে একাধিক ডাক্তার আছেন। কাজটি পর্দা থেকে করুন।"],
  [/already closed/i, "আজকের হিসাব বন্ধ হয়ে গেছে।"],
];

async function guarded(fn: () => Promise<Outcome>): Promise<Outcome> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Stop) return e.out;
    if (e instanceof ApiError) {
      const known = ERRORS.find(([re]) => re.test(e.message))?.[1];
      const reply = known ?? (e.status === 403 ? "এই কাজের অনুমতি আপনার নেই।" : e.status === 401 ? "আবার লগইন করুন।" : "কাজটি করা গেল না।");
      return say(reply, { ok: false, items: known ? undefined : [e.message] });
    }
    throw e;
  }
}

export const hasHandler = (code: string) => code in HANDLERS;
export const act = (code: string, c: Ctx) => guarded(() => HANDLERS[code](c));
export const run = (plan: Plan, c: Pick<Ctx, "api">) => guarded(() => RUN[plan.code](c, plan.data));
