import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { hasHandler, type Person } from "./actions";
import * as B from "./bangla";
import { COMMANDS } from "./commands.generated";
import { voiceRole } from "./commands";
import { Conversation, type Deps, type Talk } from "./conversation";
import { ApiError, EngineDown, localThink, NeedLocal, type Api, type Think } from "./engine";
import { doseFor, ground, medicineOrder } from "./grounding";
import { fits, NAME, noteIn, NUMBER, recall, shapeOf } from "./learning";
import type { Entry, Memory } from "./memory";

const TODAY = "2026-12-30"; // Wednesday

test("the API knows every command of the voice service", () => {
  const cat = JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "voice-service", "commands.json"), "utf8"));
  assert.deepEqual(COMMANDS, cat.commands.map(({ code, title, roles, slots, confirm, examples }: any) => ({ code, title, roles, slots, confirm, examples })));
  for (const c of COMMANDS) assert.ok(hasHandler(c.code), c.code);
});

test("numbers", () => {
  const ns = (s: string) => B.numbersIn(s).map((x) => x.n);
  assert.deepEqual(ns("প্রেশার একশো বিশ বাই আশি"), [120, 80]);
  assert.deepEqual(ns("এক হাজার দুইশো টাকা"), [1200]);
  assert.deepEqual(ns("পাঁচশো টাকা"), [500]);
  assert.deepEqual(ns("দশ মিনিটের বিরতি"), [10]);
  assert.deepEqual(ns("বয়স পঁয়তাল্লিশ"), [45]);
  assert.deepEqual(ns("দিনে তিনবার"), [3]);
  assert.deepEqual(ns("৫০০ টাকা"), [500]);
  assert.equal(B.bpOf("140/90"), "140/90");
  assert.equal(B.bpOf("80/120"), null);
  assert.equal(B.phoneOf("০১৭১২৩৪৫৬৭৮"), "01712345678");
  assert.equal(B.phoneOf("123"), null);
});

test("yes, no and choices", () => {
  for (const y of ["হ্যাঁ", "জি", "হ্যাঁ করো", "ঠিক আছে"]) assert.equal(B.yesNo(y), "yes", y);
  for (const n of ["না", "না থাক", "দরকার নেই", "করো না"]) assert.equal(B.yesNo(n), "no", n);
  assert.equal(B.yesNo("পরের রোগী কে"), null);
  assert.equal(B.choiceOf("দুই নম্বর", 3), 1);
  assert.equal(B.choiceOf("দ্বিতীয়টা", 3), 1);
  assert.equal(B.choiceOf("নয়", 3), null);
});

test("dates", () => {
  assert.equal(B.dateIn("কাল কয়টা অ্যাপয়েন্টমেন্ট", TODAY), "2026-12-31");
  assert.equal(B.dateIn("পরশুর বুকিং", TODAY), "2027-01-01");
  assert.equal(B.dateIn("শনিবার কারা আসবে", TODAY), "2027-01-02");
  assert.equal(B.dateIn("সাত দিন পর আসতে বলো", TODAY), "2027-01-06");
  assert.equal(B.dateIn("এক মাস পর ফলোআপ", TODAY), "2027-01-30");
  assert.equal(B.dateIn("পনেরো তারিখে বুক করো", TODAY), "2027-01-15");
  assert.equal(B.dateIn("অ্যাপয়েন্টমেন্ট দাও", TODAY), null);
  assert.equal(B.timeBn("18:30"), "সন্ধ্যা সাড়ে ৬টায়");
});

test("names across scripts", () => {
  const list = ["Md. Rahim Uddin", "Abdul Karim", "Salma Begum", "Nasrin Akter"].map((name) => ({ name }));
  const find = (s: string) => B.matchNames(s, list, (p) => p).map((p) => p.name);
  assert.deepEqual(find("রহিম"), ["Md. Rahim Uddin"]);
  assert.deepEqual(find("করিমকে"), ["Abdul Karim"]);
  assert.deepEqual(find("সালমা বেগমের"), ["Salma Begum"]);
  assert.deepEqual(find("নাসরিন আক্তার"), ["Nasrin Akter"]);
  assert.deepEqual(find("জামাল"), []);
  assert.deepEqual(B.matchNames("রহিম উদ্দিন", [{ name: "Karim Uddin" }], (p) => p), []);
  assert.ok(B.nameScore("রহিম", { name: "Rahima Begum" }) < B.SURE_NAME);
  assert.equal(B.cleanName("এই রোগী"), "");
  assert.equal(B.cleanName("করিম সাহেব"), "করিম");
  assert.equal(B.fullName("জামাল", "জামাল হোসেনকে ডাকো"), "জামাল হোসেন");
  assert.equal(B.of("করিম"), "করিমের");
  assert.equal(B.of("সালমা"), "সালমার");
});

test("medicines and speech", () => {
  assert.equal(B.doseOf("1+0+1"), "1+0+1");
  assert.equal(B.doseOf("0+0+0"), null);
  assert.equal(B.durationIn("মোনাস দশ রাতে একটা চৌদ্দ দিন"), "14d");
  assert.ok(B.drugScore("seklo", "seclo") > B.drugScore("seklo", "sergel"));
  assert.ok(B.drugScore("সেকলো", "seclo") > 0.7);
  assert.equal(B.speakable("প্রেশার ১২০/৮০"), "প্রেশার একশো বিশ বাই আশি");
  assert.equal(B.speakable("১৫০০০০ টাকা"), "এক লাখ পঞ্চাশ হাজার টাকা");
  assert.equal(B.speakable("Napa পাঁচশো মিলিগ্রাম"), "নাপা পাঁচশো মিলিগ্রাম");
  assert.equal(B.speakable("Seclo বিশ"), "সেকলো বিশ");
  assert.equal(B.speakable("Nasrin Akter এর পাতা খুলছি।"), "নাসরিন আক্তার এর পাতা খুলছি।");
  assert.equal(B.speakable("Md. Rahim Uddin"), "মোহাম্মদ রহিম উদ্দিন");
  assert.equal(B.speakable("এখন Green Life Chamber চেম্বার খোলা আছে।"), "এখন গ্রিন লাইফ চেম্বার খোলা আছে।");
  assert.match(B.speakable("Hemoglobin 12.5 g/dL"), /বারো দশমিক পাঁচ গ্রাম প্রতি ডেসিলিটার/);
  assert.equal(B.chamberSaid("Green Life Chamber"), "Green Life Chamber");
  assert.equal(B.chamberSaid("Main"), "Main চেম্বার");
  assert.equal(voiceRole("DOCTOR"), "doctor");
  assert.equal(voiceRole("ASSISTANT"), "assistant");
  assert.equal(voiceRole("ADMIN"), null);
  assert.equal(voiceRole("SUPER_ADMIN"), null);
});

test("what was said outranks what the model guessed", () => {
  assert.deepEqual(medicineOrder("নাপা পাঁচশো দিনে তিনবার পাঁচ দিন লিখে দাও"), { duration: "5d", strength: "500", dose: "1+1+1" });
  assert.deepEqual(medicineOrder("মোনাস দশ রাতে একটা, চৌদ্দ দিন চলবে"), { duration: "14d", strength: "10", dose: "0+0+1", unit: "piece" });
  assert.deepEqual(medicineOrder("ওকে সার্জেল চল্লিশ খাবারের আগে দুই বেলা লিখো"), { timing: "before_food", strength: "40", dose: "1+0+1" });
  assert.deepEqual(medicineOrder("একটা অ্যান্টাসিড সিরাপ দুই চামচ করে সাত দিন অ্যাড করো"), { form: "syrup", duration: "7d" });
  assert.equal(medicineOrder("নাপা রাতে আধাটা").dose, "0+0+0.5");
  for (const t of ["নাপা সকালে দুইটা রাতে একটা", "নাপা সপ্তাহে দুইবার", "নাপা পাঁচ এমএল দিনে তিনবার", "নাপা দিনে একবার"]) assert.equal(medicineOrder(t).dose, undefined, t);
  assert.deepEqual(doseFor("Syrup", "নাপা দিনে তিনবার", "1+1+1"), { dose: "", blank: true });
  assert.deepEqual(doseFor("Syrup", "নাপা দুই চামচ দিনে তিনবার", "2+2+2"), { dose: "2+2+2", blank: false });
  assert.deepEqual(ground("record_vitals", ["patient", "serial", "bp", "pulse"], "প্রেশার একশো ত্রিশ বাই পঁচাশি পালস আশি", { bp: "130/50" }), { bp: "130/85", pulse: "80" });
  assert.deepEqual(ground("collect_fee", ["patient", "serial", "amount"], "বারো নম্বর সিরিয়াল থেকে এক হাজার দুইশো টাকা পেয়েছি", {}), { serial: "12", amount: "1200" });
  assert.deepEqual(ground("recent_activity", ["person"], "আজ কে কী করেছে", { person: "없음" }), {});
  assert.deepEqual(ground("pause_queue", ["minutes"], "পনেরো মিনিটের ব্রেক দাও", {}), { minutes: "15" });
});

test("learning keeps the shape, not the person", () => {
  const s = shapeOf("নাসরিন আক্তারের কাছ থেকে আটশো টাকা নিয়েছি", { names: ["নাসরিন আক্তার"] });
  assert.equal(s, `${NAME} কাছ থেকে ${NUMBER} টাকা নিয়েছি`);
  assert.deepEqual(fits(s, "করিমের কাছ থেকে পাঁচশো টাকা নিয়েছি"), { score: 1, gap: "করিমের" });
  const mem = [{ key: s, value: "collect_fee", weight: 3, usedAt: new Date() }];
  assert.equal(recall("করিমের কাছ থেকে পাঁচশো টাকা নিয়েছি", mem, () => true).sure?.code, "collect_fee");
  assert.equal(recall("করিমের কাছ থেকে পাঁচশো টাকা নিয়েছি", mem, () => false).sure, null);
  assert.equal(recall("করিমের কাছ থেকে পাঁচশো টাকা নিয়েছি", [{ ...mem[0], weight: 1 }], () => true).sure, null);
  assert.equal(noteIn("মনে রাখো, আমার চেম্বার শুক্রবার বন্ধ"), "আমার চেম্বার শুক্রবার বন্ধ");
});

// ---- conversation ----
const P: Person[] = [
  { id: "p1", name: "Rahim Uddin", ageYears: 40, phone: "01711111111" },
  { id: "p2", name: "Salma Begum", ageYears: 30, phone: "01722222222" },
  { id: "p3", name: "Karim Ahmed", ageYears: 50, phone: "01733333333" },
  { id: "p4", name: "Karim Mia", ageYears: 60, phone: "01744444444" },
];

function world(answers: Record<string, { code: string; slots?: Record<string, string> }> = {}) {
  const calls: { m: string; path: string; body?: any }[] = [];
  const store: Entry[] = [];
  let talk: Talk | null = null;
  const used = new Set<string>();
  const rows = [{ id: "q1", patientId: "p1", serial: 1, status: "waiting", vitalsJson: { temp: "99" }, patient: P[0] }];
  let pause: { text: string; textBn: string } | null = null;
  let asked = 0;
  const memory: Memory = {
    list: async () => store,
    learn: async (_u, kind, key, value, gain) => {
      const e = store.find((x) => x.kind === kind && x.key === key);
      if (e) {
        e.weight = e.value === value ? e.weight + gain : gain;
        e.value = value;
      } else if (gain > 0) store.push({ id: String(store.length), kind, key, value, weight: gain, uses: 1, usedAt: new Date() });
    },
    forget: async () => undefined,
  };
  const api: Api = async (m, path, body) => {
    calls.push({ m, path, body });
    if (path === "/chambers" && m === "GET") return [{ id: "c1", name: "Main" }];
    if (path === "/chambers" && m === "POST") return { id: "c2", name: (body as { name: string }).name };
    if (path.startsWith("/users?")) return { items: [{ id: "a1", fullName: "Nila" }] };
    if (path === "/print-profiles") return [{ id: "pr1", name: "A4 pad" }];
    if (path.startsWith("/chambers/desk-status")) return { doctorDoesOwnIntake: true };
    if (path.startsWith("/queue/board")) return { rows, booked: [], pause };
    if (path.startsWith("/queue/setup")) return { screenKey: "scr1" };
    if (path.startsWith("/queue?")) return rows;
    if (path === "/queue/call") return rows.find((r) => r.id === (body as { id?: string })?.id) ?? rows[0];
    if (path === "/queue/pause") {
      pause = { text: (body as { text?: string }).text ?? "", textBn: (body as { textBn?: string }).textBn ?? "" };
      return pause;
    }
    if (path === "/queue/resume") {
      pause = null;
      return null;
    }
    if (path === "/queue/order") return {};
    if (path === "/queue") return { serial: 2, patient: P[1] };
    if (path.includes("/name")) return { name: "Rahim Uddin", nameBn: "", suggested: "রহিম উদ্দিন" };
    if (path.startsWith("/queue/")) return {};
    if (path.startsWith("/visit-fees/desk")) return { canCollect: true, doctorId: "d1", queue: [{ queueItemId: "q1", serial: 1, status: "waiting", feeBdt: 500, paid: false, patient: P[0] }] };
    if (path === "/visit-fees/collect") return {};
    if (path === "/patients") return { id: "p9", ...(body as object) };
    if (path.startsWith("/medicines/search")) return [{ id: "m1", brand: "Napa", generic: "Paracetamol", strength: "500 mg", form: "Tablet" }, { id: "m2", brand: "Napa", generic: "Paracetamol", strength: "665 mg", form: "Tablet" }];
    if (path.startsWith("/appointments")) return [{ patient: P[1], visitType: "followup", time: "10:00", status: "confirmed" }];
    if (path.startsWith("/library")) return [{ id: "l1", title: "Diabetes care" }];
    throw new ApiError(403, "Forbidden");
  };
  const think: Think = async (op, body) => {
    asked++;
    if (op === "reply") return { text: "" };
    const a = answers[body.text as string];
    if (body.fields) return { slots: a?.slots ?? {} };
    return a ?? { code: "other" };
  };
  const deps: Deps = {
    memory, api, think, today: TODAY,
    talks: { get: async () => (talk ? structuredClone(talk) : null), put: async (_u, t) => void (talk = structuredClone(t)), once: async (k) => !used.has(k) && !!used.add(k) },
    patients: async () => P, patient: async (id) => P.find((p) => p.id === id) ?? null, brands: async () => ["Napa"],
  };
  const conv = (role: "doctor" | "assistant" | "admin" = "doctor", more: Partial<Deps> = {}) => new Conversation({ id: "u1", role, clinicId: "k1" }, { ...deps, ...more });
  return { conv, calls, store, rows, asked: () => asked, writes: () => calls.filter((c) => c.m !== "GET") };
}

test("a question is answered at once", async () => {
  const w = world();
  const r = await w.conv().handle({ text: "আজ কতজন রোগী অপেক্ষা করছে" });
  assert.equal(r.reply, "এখনো ১ জন রোগী অপেক্ষা করছেন।");
  assert.equal(r.speak, "এখনো এক জন রোগী অপেক্ষা করছেন।");
});

test("changes wait for a yes and run once", async () => {
  const t = "সালমার জন্য একটা টোকেন দাও";
  const w = world({ [t]: { code: "give_serial", slots: { patient: "সালমা" } } });
  const a = await w.conv().handle({ text: t });
  assert.equal(a.status, "confirm");
  assert.equal(w.writes().length, 0);
  const b = await w.conv().handle({ text: "হ্যাঁ" });
  assert.match(b.reply, /২/);
  assert.deepEqual(w.writes()[0].body, { chamberId: "c1", patientId: "p2" });
  await w.conv().handle({ text: "", press: { turn: a.turn!, answer: "yes" } });
  assert.equal(w.writes().length, 1);
  // Learned, without the name: the same shape for someone else skips routing.
  assert.equal(w.store[0].key, `${NAME} জন্য ${NUMBER} টোকেন দাও`);
  const c = await w.conv().handle({ text: "করিম মিয়ার জন্য একটা টোকেন দাও" });
  assert.equal(c.source, "memory");
  assert.equal(c.status, "confirm");
});

test("no cancels", async () => {
  const t = "রহিমের ভিজিট জমা নাও";
  const w = world({ [t]: { code: "collect_fee", slots: { patient: "রহিম" } } });
  assert.equal((await w.conv().handle({ text: t })).status, "confirm");
  assert.equal((await w.conv().handle({ text: "না" })).status, "done");
  assert.equal(w.writes().length, 0);
});

test("a phone finds a patient the doctor can open when search lists only their own", async () => {
  const t = "০১৭১১১১১১১১ খুঁজে দাও";
  const w = world({ [t]: { code: "find_patient", slots: { phone: "01711111111" } } });
  const r = await w.conv().handle({ text: t });
  assert.equal(r.status, "done");
  assert.match(r.reply, /Rahim|রহিম/);
});

test("several matches are offered and missing details asked", async () => {
  const w = world({ "করিমকে খোঁজো": { code: "find_patient", slots: { patient: "করিম" } }, "নতুন রোগী নাও": { code: "register_patient" } });
  const a = await w.conv().handle({ text: "করিমকে খোঁজো" });
  assert.equal(a.status, "choose");
  assert.equal(a.options!.length, 2);
  assert.equal((await w.conv().handle({ text: "দুই" })).status, "done");
  assert.equal((await w.conv().handle({ text: "নতুন রোগী নাও" })).status, "ask");
  assert.equal((await w.conv().handle({ text: "জামাল হোসেন" })).status, "ask");
  assert.equal((await w.conv().handle({ text: "চল্লিশ" })).status, "confirm");
  await w.conv().handle({ text: "হ্যাঁ" });
  assert.equal(w.writes()[0].body.ageYears, 40);
  assert.equal(w.writes()[0].body.nameBn, "জামাল হোসেন");
});

test("vitals keep what was there", async () => {
  const t = "রহিমের প্রেশার একশো বিশ আশি";
  const w = world({ [t]: { code: "record_vitals", slots: { patient: "রহিম", bp: "120/80" } } });
  await w.conv().handle({ text: t });
  await w.conv().handle({ text: "জি" });
  assert.deepEqual(w.writes()[0].body, { vitalsJson: { temp: "99", bp: "120/80" } });
});

test("roles and locks hold", async () => {
  const t = "আজকের আয় কত বলো";
  const w = world({ [t]: { code: "income_report" } });
  assert.equal((await w.conv("assistant").handle({ text: t })).status, "unknown");
  assert.equal(w.calls.length, 0);
  assert.equal((await w.conv("doctor").handle({ text: t })).reply, "এই কাজের অনুমতি আপনার নেই।");
});

test("doctor pages are read from the words", () => {
  assert.equal(B.pageIn("একাউন্ট ট্যাব টা খোলো")?.id, "accounts");
  assert.equal(B.pageIn("চেম্বার ট্যাব এ যাও")?.id, "chambers");
  assert.deepEqual(B.doctorPanel("একাউন্ট ট্যাব টা খোলো"), { code: "open_page", slots: { page: "accounts" } });
  assert.deepEqual(B.doctorPanel("চেম্বার ট্যাব এ যাও"), { code: "open_page", slots: { page: "chambers" } });
  assert.deepEqual(B.doctorPanel("চেম্বার এড করো"), { code: "add_chamber", slots: {} });
  assert.equal(B.chamberNameIn("উত্তরা নামে নতুন চেম্বার যোগ করো"), "উত্তরা");
  assert.match(String((B.doctorPanel("চেম্বার ডিলিট করো") as { refuse: string }).refuse), /মুছে/);
  assert.deepEqual(B.doctorPanel("সিরিয়ালের পাতা খোলো"), { code: "open_page", slots: { page: "queue" } });
  assert.deepEqual(B.doctorPanel("রোগীদের পাতা খোলো"), { code: "open_page", slots: { page: "patients" } });
  assert.deepEqual(B.doctorPanel("কারা অপেক্ষা করছে"), { code: "list_waiting", slots: {} });
  assert.equal((B.doctorPanel("রহিমকে ডাকো") as { code: string }).code, "call_patient");
  assert.equal((B.doctorPanel("রহিমের প্রেসক্রিপশন খোলো") as { code: string }).code, "open_rx");
  assert.equal((B.doctorPanel("পরের রোগীকে ডাকো") as { code?: string } | null)?.code ?? null, null);
  assert.deepEqual(B.doctorPanel("স্পন্দন, Rx Editor Tab এর Advice section এ add করো, 'রাতে নাক ডাকবেন না'"), {
    code: "add_rx_item",
    slots: { section: "adv", text: "রাতে নাক ডাকবেন না" },
  });
  assert.deepEqual(B.doctorPanel("চিফ কমপ্লেইনে মাথা ব্যথা যোগ করো"), { code: "add_rx_item", slots: { section: "cc", text: "মাথা ব্যথা" } });
  assert.deepEqual(B.doctorPanel("অ্যালার্জি হিস্টরিতে পেনিসিলিন যোগ করো"), { code: "add_rx_item", slots: { section: "hx", text: "পেনিসিলিন", history: "allergy" } });
  assert.deepEqual(B.doctorPanel("Rx Editor Tab খোলো"), { code: "open_page", slots: { page: "rx" } });
  assert.deepEqual(B.doctorPanel("Advice এ add করো 'রাতে নাক ডাকবেন না' আর 'ধূমপান করবেন না'"), {
    code: "add_rx_item",
    slots: { section: "adv", text: "রাতে নাক ডাকবেন না\nধূমপান করবেন না" },
  });
  assert.deepEqual(B.doctorPanel("ওটা সরাও"), { code: "remove_rx_item", slots: { last: "yes" } });
  assert.deepEqual(B.doctorPanel("Advice থেকে রাতে নাক ডাকবেন না সরাও"), { code: "remove_rx_item", slots: { section: "adv", text: "রাতে নাক ডাকবেন না" } });
  assert.deepEqual(B.doctorPanel("Advice এর 'রাতে নাক ডাকবেন না' কে বদলে 'রাতে ঘুমাবেন'"), {
    code: "edit_rx_item",
    slots: { text: "রাতে নাক ডাকবেন না", section: "adv", next: "রাতে ঘুমাবেন" },
  });
  assert.deepEqual(B.doctorPanel("Counselling এ add করো পানি বেশি খাবেন", { lists: [{ id: "c1", title: "Counselling" }] }), {
    code: "add_rx_item",
    slots: { section: "custom:c1", text: "পানি বেশি খাবেন" },
  });
  assert.deepEqual(B.doctorPanel("ENT exam এ কানের পর্দা লাল লিখো"), { code: "add_rx_item", slots: { section: "form:ent-exam", text: "কানের পর্দা লাল" } });
  assert.deepEqual(B.doctorPanel("Pictures থেকে ডান কান লাল মুছে দাও"), { code: "remove_rx_item", slots: { section: "form:exam-pictures", text: "ডান কান লাল" } });
  assert.equal(B.hearFix("এডভাইজ সেকশনে যোগ করো"), "অ্যাডভাইস সেকশনে যোগ করো");
  assert.equal(B.hearFix("পিকচার্স এ লিখো"), "পিকচার এ লিখো");
  assert.equal(B.repairBrands(B.hearFix("নপা পাঁচশো"), ["Napa"]), "নাপা পাঁচশো");
  assert.equal(B.repairBrands("ওটা সরাও", ["Sara", "Napa"]), "ওটা সরাও");
  assert.equal(B.repairBrands("চেম্বার ডিলিট করো", ["Dilyt"]), "চেম্বার ডিলিট করো");
  assert.equal(B.repairBrands("নামাজের বিরতি বন্ধ করো", ["Burat", "Benda"]), "নামাজের বিরতি বন্ধ করো");
  assert.deepEqual(B.doctorPanel("এখন কাকে দেখছেন"), { code: "now_seeing", slots: {} });
  assert.deepEqual(B.doctorPanel("আবার ডাকো"), { code: "call_again", slots: {} });
  assert.deepEqual(B.doctorPanel("রহিমকে সামনে আনো"), { code: "move_queue", slots: { patient: "রহিমকে" } });
  assert.equal((B.doctorPanel("রহিমের ভিজিট ফলোআপ বদলাও") as { code: string; slots: { kind: string } }).slots.kind, "followup");
  assert.deepEqual(B.doctorPanel("লাইভ প্রিভিউ খোলো"), { code: "open_live_screen", slots: {} });
  assert.deepEqual(B.doctorPanel("কিউ সেটআপ খোলো"), { code: "open_page", slots: { page: "queue_setup" } });
  assert.equal((B.doctorPanel("নামাজের বিরতি দাও") as { code: string; slots: { kind: string } }).slots.kind, "prayer");
  assert.deepEqual(B.doctorPanel("নামাজের বিরতি বন্ধ করো"), { code: "resume_queue", slots: {} });
  assert.deepEqual(B.doctorPanel("বিরতি বন্ধ করো"), { code: "resume_queue", slots: {} });
  assert.deepEqual(B.doctorPanel("নামাজ শেষ"), { code: "resume_queue", slots: {} });
  assert.equal((B.doctorPanel("সিরিয়াল বন্ধ করো") as { code: string }).code, "pause_queue");
  assert.deepEqual(B.doctorPanel("জরুরি ঘোষণা বন্ধ করো"), { code: "resume_queue", slots: {} });
  assert.deepEqual(B.doctorPanel("ঘোষণা বন্ধ করো"), { code: "resume_queue", slots: {} });
  assert.deepEqual(B.doctorPanel("বিশ্রাম শেষ"), { code: "resume_queue", slots: {} });
  assert.equal(B.doctorPanel("নামাজ পড়ে এসেছি"), null);
  assert.equal(B.doctorPanel("জরুরি রোগী আছে"), null);
  assert.equal(B.doctorPanel("দেরি হয়ে গেছে"), null);
  assert.equal((B.doctorPanel("জরুরি ঘোষণা দাও") as { slots: { kind: string } }).slots.kind, "emergency");
  assert.equal((B.doctorPanel("এই রোগী আসেনি") as { slots: { patient?: string } }).slots.patient ?? "", "");
  assert.equal(B.repairBrands("লাইভ প্রিভিউ খোলো", ["Provia"]), "লাইভ প্রিভিউ খোলো");
  assert.equal(B.repairBrands("রহিম আসেনি", ["Asen"]), "রহিম আসেনি");
  assert.equal(B.repairBrands("ফি বাকি কার", ["Baka"]), "ফি বাকি কার");
  assert.equal(B.repairBrands("নাপা পাঁচশো", ["Napa", "Pachish"]), "নাপা পাঁচশো");
  assert.equal((B.doctorPanel("লাইভ প্রিভিউ বন্ধ করো") as { code: string }).code, "open_live_screen");
  assert.equal((B.doctorPanel("ওয়েটিং স্ক্রিন বন্ধ করো") as { slots: { close?: string } }).slots.close, "yes");
  assert.equal((B.doctorPanel("প্রিভিউ বন্ধ করো") as { slots: { close?: string } }).slots.close, "yes");
  assert.equal(B.doctorPanel("নামাজ চলছে"), null);
  assert.equal(B.doctorPanel("জরুরি ঘোষণা"), null);
  assert.equal(B.doctorPanel("বিরতি চলছে"), null);
  assert.equal((B.doctorPanel("সিরিয়াল একটু বন্ধ রাখো") as { code: string }).code, "pause_queue");
  assert.equal((B.doctorPanel("কিছুক্ষণ রোগী পাঠিও না") as { code: string }).code, "pause_queue");
  assert.equal((B.doctorPanel("একটু বিশ্রাম নেব") as { code: string }).code, "pause_queue");
  assert.deepEqual(B.doctorPanel("কিউ রিজিউম করো"), { code: "resume_queue", slots: {} });
  assert.deepEqual(B.doctorPanel("আবার রোগী দেখা শুরু করো"), { code: "resume_queue", slots: {} });
  assert.deepEqual(B.doctorPanel("বিশ্রাম নেওয়া হয়ে গেছে"), { code: "resume_queue", slots: {} });
  assert.equal((B.doctorPanel("সালমার ভিজিট ফলোআপ করে দাও") as { code: string }).code, "set_visit_type");
  assert.equal(B.doctorPanel("এক মাস পর ফলোআপ দাও"), null);
  assert.equal((B.doctorPanel("ডায়াগনোসিসের লাইনটা বদলে দাও") as { code: string }).code, "edit_rx_item");
  assert.equal((B.doctorPanel("চিফ কমপ্লেইনের মাথা ব্যথা কে মাথা ঘোরা করো") as { slots: { next?: string } }).slots.next, "মাথা ঘোরা");
  assert.equal(B.saidFits("pause_queue", "বিরতি চলছে"), false);
  assert.equal(B.saidFits("add_queue_patient", "জরুরি রোগী আছে"), false);
  assert.equal(B.saidFits("resume_queue", "প্রিভিউ বন্ধ করো"), false);
  assert.equal(B.clinicOrder("জরুরি রোগী দেখছি"), true);
  assert.equal(B.hearFix("স্ক্রিনে দেখাও যে নামাজের burat চলছে"), "স্ক্রিনে দেখাও যে নামাজের বিরতি চলছে");
  assert.equal(B.hearFix("নামাজের বাত দাও"), "নামাজের বিরতি দাও");
  assert.equal(B.hearFix("আজকের কিপ খোলো"), "আজকের কিউ খোলো");
  assert.deepEqual(B.doctorPanel(B.hearFix("আজকের কিপ খোলো")), { code: "open_page", slots: { page: "queue" } });
  assert.equal(B.hearFix("রাই প্রিবিউ খোলো"), "লাইভ প্রিভিউ খোলো");
  assert.deepEqual(B.doctorPanel(B.hearFix("রাই প্রিবিউ খোলো")), { code: "open_live_screen", slots: {} });
  assert.equal(B.hearFix("নাপাশো যোগ করো"), "নাপা পাঁচশো যোগ করো");
  assert.equal(medicineOrder(B.hearFix("নাপাশো যোগ করো")).strength, "500");
  assert.equal((B.doctorPanel(B.hearFix("স্ক্রিনে দেখাও যে নামাজের burat চলছে")) as { code: string; slots: { kind: string; show?: string } }).slots.kind, "prayer");
  assert.equal((B.doctorPanel("স্ক্রিনে দেখাও যে নামাজের বিরতি চলছে") as { slots: { show?: string } }).slots.show, "yes");
  assert.equal(B.clinicOrder("স্ক্রিনে দেখাও যে নামাজের বিরতি চলছে"), true);
  assert.equal(B.clinicOrder("আজ আবহাওয়া কেমন"), false);
  assert.equal(B.spokenNameIn("রহিমের উচ্চারণ রহিম"), "রহিম");
});

test("a doctor can open a tab and add a chamber", async () => {
  const w = world();
  const open = await w.conv().handle({ text: "একাউন্ট ট্যাব টা খোলো" });
  assert.equal(open.code, "open_page");
  assert.deepEqual(open.client, { type: "open_page", path: "/accounts" });
  assert.equal(w.asked(), 0);
  const ask = await w.conv().handle({ text: "চেম্বার এড করো" });
  assert.equal(ask.status, "ask");
  const named = await w.conv().handle({ text: "উত্তরা" });
  assert.equal(named.status, "confirm");
  assert.equal(w.writes().length, 0);
  const done = await w.conv().handle({ text: "হ্যাঁ" });
  assert.match(done.reply, /উত্তরা/);
  assert.deepEqual(w.writes()[0], { m: "POST", path: "/chambers", body: { name: "উত্তরা" } });
  assert.equal(done.client?.type, "open_page");
  assert.equal((await w.conv().handle({ text: "লগআউট করো" })).reply.includes("লগআউট"), true);
});

test("a doctor can run the day's queue by voice", async () => {
  const w = world();
  const names = await w.conv().handle({ text: "কারা অপেক্ষা করছে" });
  assert.match(names.reply, /রহিম/);
  assert.equal(w.asked(), 0);
  const called = await w.conv().handle({ text: "রহিমকে ডাকো" });
  assert.match(called.reply, /ডাকা/);
  assert.equal(w.writes()[0].path, "/queue/call");
  const rx = await w.conv().handle({ text: "রহিমের প্রেসক্রিপশন খোলো" });
  assert.deepEqual(rx.client, { type: "open_rx", patientId: "p1" });
  const unpaid = await w.conv().handle({ text: "কারা টাকা দেয়নি" });
  assert.match(unpaid.reply, /বাকি/);
  const follow = await w.conv().handle({ text: "আজকের ফলোআপ কারা" });
  assert.match(follow.reply, /সালমা/);
  const lib = await w.conv().handle({ text: "লাইব্রেরিতে ডায়াবেটিস খোঁজো" });
  assert.match(lib.reply, /Diabetes care/);
  assert.match(String(lib.client?.type === "open_page" ? lib.client.path : ""), /library/);
  w.rows[0].status = "current";
  const done = await w.conv().handle({ text: "ভিজিট শেষ" });
  assert.equal(done.status, "confirm");
  await w.conv().handle({ text: "হ্যাঁ" });
  assert.deepEqual(w.writes().at(-1), { m: "PATCH", path: "/queue/q1", body: { status: "done" } });
});

test("a doctor can do the rest of the Queue tab by voice", async () => {
  const w = world();
  w.rows[0].status = "current";
  const seeing = await w.conv().handle({ text: "এখন কাকে দেখছেন" });
  assert.match(seeing.reply, /রহিম|Rahim/);
  const again = await w.conv().handle({ text: "আবার ডাকো" });
  assert.match(again.reply, /আবার ডাকা/);
  assert.equal(w.writes().at(-1)?.path, "/queue/call");
  const skip = await w.conv().handle({ text: "এই রোগী আসেনি" });
  assert.equal(skip.status, "confirm");
  await w.conv().handle({ text: "হ্যাঁ" });
  assert.deepEqual(w.writes().at(-1), { m: "PATCH", path: "/queue/q1", body: { status: "skipped" } });
  w.rows[0].status = "skipped";
  const back = await w.conv().handle({ text: "রহিমকে আবার লাইনে আনো" });
  assert.equal(back.status, "confirm");
  await w.conv().handle({ text: "হ্যাঁ" });
  assert.deepEqual(w.writes().at(-1), { m: "PATCH", path: "/queue/q1", body: { status: "waiting" } });
  w.rows[0].status = "waiting";
  w.rows.push({ id: "q2", patientId: "p2", serial: 2, status: "waiting", vitalsJson: {}, patient: P[1] });
  const front = await w.conv().handle({ text: "সালমাকে সামনে আনো" });
  assert.match(front.reply, /সামনে/);
  assert.deepEqual(w.writes().at(-1)?.body, { chamberId: "c1", items: ["q:q2", "q:q1"] });
  const typed = await w.conv().handle({ text: "রহিমের ভিজিট ফলোআপ বদলাও" });
  assert.match(typed.reply, /ফলোআপ/);
  assert.deepEqual(w.writes().at(-1), { m: "PATCH", path: "/queue/q1", body: { visitType: "followup" } });
  const said = await w.conv().handle({ text: "রহিমের উচ্চারণ রহিম" });
  assert.match(said.reply, /রহিম/);
  assert.equal(w.writes().at(-1)?.path, "/queue/q1/name");
  const prayer = await w.conv().handle({ text: "নামাজের বিরতি দাও" });
  assert.match(prayer.reply, /নামাজ/);
  assert.match(String((w.writes().at(-1)?.body as { textBn?: string })?.textBn), /নামাজ/);
  const shown = await w.conv().handle({ text: "স্ক্রিনে দেখাও যে নামাজের burat চলছে" });
  assert.equal(shown.code, "pause_queue");
  assert.match(shown.reply, /নামাজের বিরতি/);
  assert.match(String((w.writes().filter((c) => c.path === "/queue/pause").at(-1)?.body as { textBn?: string })?.textBn), /নামাজ/);
  assert.deepEqual(shown.client, { type: "open_screen", screenKey: "scr1" });
  const stopped = await w.conv().handle({ text: "নামাজের বিরতি বন্ধ করো" });
  assert.equal(stopped.code, "resume_queue");
  assert.match(stopped.reply, /নামাজের বিরতি বন্ধ/);
  assert.equal(w.writes().at(-1)?.path, "/queue/resume");
  assert.equal(w.asked(), 0);
  const screen = await w.conv().handle({ text: "লাইভ প্রিভিউ খোলো" });
  assert.deepEqual(screen.client, { type: "open_screen", screenKey: "scr1" });
  const shut = await w.conv().handle({ text: "লাইভ প্রিভিউ বন্ধ করো" });
  assert.equal(shut.client, undefined);
  assert.match(shut.reply, /বন্ধ করা যায় না/);
  const emergency = await w.conv().handle({ text: "জরুরি ঘোষণা দাও" });
  assert.match(emergency.reply, /জরুরি/);
  const clear = await w.conv().handle({ text: "জরুরি ঘোষণা বন্ধ করো" });
  assert.equal(clear.code, "resume_queue");
  assert.equal(w.writes().at(-1)?.path, "/queue/resume");
  const setup = await w.conv().handle({ text: "কিউ সেটআপ খোলো" });
  assert.deepEqual(setup.client, { type: "open_page", path: "/queue/setup" });
  const added = await w.conv().handle({ text: "করিম আহমেদকে লাইনে যোগ করো" });
  assert.equal(added.status, "confirm");
  await w.conv().handle({ text: "না" });
  const mention = world({ "বিরতি চলছে": { code: "pause_queue" }, "জরুরি রোগী আছে": { code: "add_queue_patient" }, "প্রিভিউ বন্ধ করো": { code: "resume_queue" } });
  assert.equal((await mention.conv().handle({ text: "বিরতি চলছে" })).code, undefined);
  assert.equal(mention.writes().length, 0);
  assert.equal((await mention.conv().handle({ text: "জরুরি রোগী আছে" })).code, undefined);
  const preview = await mention.conv().handle({ text: "প্রিভিউ বন্ধ করো" });
  assert.equal(preview.code, "open_live_screen");
  assert.match(preview.reply, /বন্ধ করা যায় না/);
  const visit = await w.conv().handle({ text: "সালমার ভিজিট ফলোআপ করে দাও" });
  assert.equal(visit.code, "set_visit_type");
  const change = await w.conv().handle({ text: "ডায়াগনোসিসের লাইনটা বদলে দাও" });
  assert.equal(change.status, "ask");
  const helper = world({ "নামাজের বিরতি বন্ধ করো": { code: "pause_queue", slots: { kind: "prayer" } } });
  assert.equal((await helper.conv("assistant").handle({ text: "নামাজের বিরতি বন্ধ করো" })).code, "resume_queue");
});

test("medicines go to the editor, with or without a patient", async () => {
  const t = "নাপা পাঁচশো দিনে তিনবার পাঁচ দিন";
  const w = world({ [t]: { code: "add_medicine", slots: { medicine: "Napa", strength: "500", dose: "1+1+1", duration: "5d" } } });
  const closed = await w.conv().handle({ text: t });
  assert.deepEqual(closed.client, { type: "add_medicine", med: { id: "m1", brand: "Napa", generic: "Paracetamol", strength: "500 mg", form: "Tablet" }, dose: "1+1+1", timing: "", duration: "5d" });
  const r = await w.conv().handle({ text: t, editor: true });
  assert.deepEqual(r.client, { type: "add_medicine", med: { id: "m1", brand: "Napa", generic: "Paracetamol", strength: "500 mg", form: "Tablet" }, dose: "1+1+1", timing: "", duration: "5d" });
  assert.equal(w.store.length, 0);
});

test("advice and other pad lines can be added with no patient", async () => {
  const t = "Rx Editor Tab এর Advice section এ add করো, 'রাতে নাক ডাকবেন না'";
  const w = world();
  const r = await w.conv().handle({ text: t });
  assert.equal(r.code, "add_rx_item");
  assert.deepEqual(r.client, { type: "add_rx_item", section: "adv", text: "রাতে নাক ডাকবেন না" });
  const cc = await w.conv().handle({ text: "চিফ কমপ্লেইনে মাথা ব্যথা যোগ করো", editor: true });
  assert.deepEqual(cc.client, { type: "add_rx_item", section: "cc", text: "মাথা ব্যথা" });
  const two = await w.conv().handle({ text: "Advice এ add করো 'রাতে নাক ডাকবেন না' আর 'ধূমপান করবেন না'" });
  assert.deepEqual(two.client, { type: "add_rx_item", section: "adv", text: "রাতে নাক ডাকবেন না", texts: ["রাতে নাক ডাকবেন না", "ধূমপান করবেন না"] });
  const undo = await w.conv().handle({ text: "ওটা সরাও" });
  assert.deepEqual(undo.client, { type: "remove_rx_item", last: true });
  const edit = await w.conv().handle({ text: "Advice এর 'রাতে নাক ডাকবেন না' কে বদলে 'রাতে ঘুমাবেন'" });
  assert.equal(edit.client?.type, "edit_rx_item");
  const pic = await w.conv().handle({ text: "Pictures এ 'ডান কান লাল' লিখো", forms: [{ id: "exam-pictures", title: "Pictures" }] });
  assert.deepEqual(pic.client, { type: "add_rx_item", section: "form:exam-pictures", text: "ডান কান লাল" });
  const gone = await w.conv().handle({ text: "Pictures থেকে ডান কান লাল মুছে দাও", forms: [{ id: "exam-pictures", title: "Pictures" }] });
  assert.deepEqual(gone.client, { type: "remove_rx_item", section: "form:exam-pictures", text: "ডান কান লাল" });
  assert.equal(w.asked(), 0);
});

test("a correction teaches the phrase", async () => {
  const w = world();
  const t = "বাইরের ভিড়টা কেমন";
  assert.equal((await w.conv().handle({ text: t })).status, "unknown");
  assert.ok(await w.conv().teach({ code: "count_waiting" }));
  const before = w.asked();
  const r = await w.conv().handle({ text: t });
  assert.equal(r.code, "count_waiting");
  assert.equal(w.asked(), before);
});

test("local models and a missing model", async () => {
  const w = world();
  const t = "বাইরে কত লোক বসে আছে";
  await assert.rejects(w.conv("doctor", { think: localThink([]) }).handle({ text: t }), NeedLocal);
  assert.equal((await w.conv("doctor", { think: localThink([{ code: "count_waiting", slots: {} }]) }).handle({ text: t })).code, "count_waiting");
  const down: Think = async () => { throw new EngineDown(); };
  assert.equal((await w.conv("doctor", { think: down }).handle({ text: "আজ কতজন রোগী অপেক্ষা করছেন" })).code, "count_waiting");
});
