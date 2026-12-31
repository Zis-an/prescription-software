/** One spoken exchange: understand, ask what is missing, confirm, act, and learn from how it went. */
import { randomUUID } from "node:crypto";
import { knownWord } from "../queue/bangla-names";
import { act, run, type ClientAction, type Ctx, type Outcome, type Person, type Plan } from "./actions";
import * as B from "./bangla";
import { commandFor, commandsFor, type VoiceCommand, type VoiceRole } from "./commands";
import { cleanSlots, EngineDown, type Api, type Slots, type Think } from "./engine";
import { ground, toAsk } from "./grounding";
import { asksNotes, GAIN, learnable, NAME, noteIn, recall, shapeOf, shapeScore } from "./learning";
import type { Entry, Kind, Memory, Talks } from "./memory";

type Turn = { id: string; code: string; shape: string | null; heard: string; slots: Slots; picked: Record<string, string>; learned: number; at: number };
type Pending =
  | { type: "confirm"; turn: Turn; plan: Plan }
  | { type: "ask"; turn: Turn; field: string; tries: number }
  | { type: "choose"; turn: Turn; field: string; options: { label: string; value: string; name?: string }[]; tries: number };

export type Talk = {
  pending?: Pending;
  last?: Turn;
  focus?: { id: string; at: number };
  /** A sentence that was not understood, in case the next one says the same thing. */
  missed?: { text: string; at: number };
};

export type Input = {
  text: string;
  chamberId?: string | null;
  patientId?: string | null;
  editor?: boolean;
  lists?: { id: string; title: string }[];
  forms?: { id: string; title: string }[];
  /** A button instead of speech. */
  press?: { turn: string; answer: "yes" | "no" | "cancel" | string };
};

export type Reply = {
  status: "done" | "confirm" | "ask" | "choose" | "unknown" | "ignored";
  turn?: string;
  heard: string;
  reply: string;
  speak: string;
  code?: string;
  title?: string;
  items?: string[];
  options?: { label: string; value: string }[];
  client?: ClientAction;
  changed?: boolean;
  /** Listen again without being called. */
  listen?: boolean;
  source?: "memory" | "model" | "example";
};

export type Who = { id: string; role: VoiceRole; clinicId: string | null; specialty?: string | null };
export type Deps = {
  memory: Memory;
  talks: Talks<Talk>;
  api: Api;
  think: Think;
  today: string;
  patients: () => Promise<Person[]>;
  patient: (id: string) => Promise<Person | null>;
  brands: () => Promise<string[]>;
  now?: () => number;
};

const SORRY = "দুঃখিত, বুঝতে পারিনি। আরেকবার বলবেন?";
const PENDING_MS = 90_000;
const RETRY_MS = 45_000;

const reply = (status: Reply["status"], heard: string, text: string, more: Partial<Reply> = {}): Reply => ({ status, heard, reply: text, speak: B.speakable(text), ...more });

/** Words that name nobody in particular. */
const GENERIC = new Set("এই ও ওর ওকে তার তাকে উনার ওনার ওনাকে উনাকে এর একে ইনি রোগী রোগীর রোগীটা রোগীটার রোগীকে পেশেন্ট পেশেন্টের".split(" ").map(B.fold));

export class Conversation {
  private later: (() => Promise<void>)[] = [];
  private mem: Entry[] = [];
  private talk: Talk = {};
  private people: Promise<Person[]> | null = null;

  constructor(private readonly who: Who, private readonly d: Deps) {}

  private now = () => (this.d.now ? this.d.now() : Date.now());
  private of = (kind: Kind) => this.mem.filter((m) => m.kind === kind);
  private cmd = (code: unknown) => commandFor(this.who.role, code);
  private patients = () => (this.people ??= this.d.patients());

  /** Learning waits until the turn is settled: a turn that needs the local model runs again from the start. */
  private learn(kind: Kind, key: string, value: string, gain: number) {
    this.later.push(() => this.d.memory.learn(this.who.id, kind, key, value, gain));
  }
  private async settle(out: Reply): Promise<Reply> {
    await this.d.talks.put(this.who.id, this.talk);
    for (const f of this.later) await f().catch((e) => console.error("voice learning failed", e instanceof Error ? e.message : e));
    return out;
  }

  async handle(input: Input): Promise<Reply> {
    [this.mem, this.talk] = await Promise.all([this.d.memory.list(this.who.id), this.d.talks.get(this.who.id).then((t) => t ?? {})]);
    const heard = B.hearFix(B.stripWake(input.text.trim().slice(0, 400)));
    let text = this.fixed(heard);
    const padTalk = this.who.role === "doctor" && !!(B.rxSectionOf(text, { lists: input.lists, forms: input.forms }) || B.rxRemoveIn(text, { lists: input.lists, forms: input.forms }) || B.rxEditIn(text, { lists: input.lists, forms: input.forms }));
    if (this.who.role === "doctor" && !padTalk) {
      const brands = await this.d.brands().catch(() => [] as string[]);
      text = B.repairBrands(text, brands);
    }
    const pending = this.talk.pending && this.now() - this.talk.pending.turn.at < PENDING_MS ? this.talk.pending : undefined;
    this.talk.pending = undefined;

    if (input.press) {
      if (!pending || pending.turn.id !== input.press.turn) return this.settle(reply("done", "", "সময় পেরিয়ে গেছে। আবার বলুন।"));
      const a = input.press.answer;
      if (a === "cancel" || a === "no") return this.settle(this.drop(pending, ""));
      if (pending.type === "confirm" && a === "yes") return this.settle(await this.execute(pending, ""));
      if (pending.type === "choose" && pending.options.some((o) => o.value === a)) return this.settle(await this.chosen(pending, a, "", input));
      return this.settle(reply("done", "", "বুঝতে পারিনি।"));
    }
    if (!B.norm(text)) {
      this.talk.pending = pending;
      return reply("unknown", "", "কিছু শুনতে পাইনি। আরেকবার বলুন।");
    }

    if (pending) {
      const out = await this.answer(pending, text, heard, input);
      if (out) return this.settle(out);
    }
    return this.settle(await this.fresh(text, heard, input));
  }

  private fixed(text: string) {
    const fixes = new Map(this.of("fix").map((f) => [f.key, f.value]));
    return fixes.size ? B.words(text).map((w) => fixes.get(w) ?? w).join(" ") : text;
  }

  private drop(p: Pending, heard: string): Reply {
    // "No" to a confirmation may be about the details, so it only weakens the link a little.
    if (p.type === "confirm" && p.turn.shape) this.learn("phrase", p.turn.shape, p.turn.code, -1);
    this.talk.last = p.turn;
    return reply("done", heard, "ঠিক আছে, বাদ দিলাম।", { turn: p.turn.id, code: p.turn.code, title: this.cmd(p.turn.code)?.title });
  }

  private async answer(p: Pending, text: string, heard: string, input: Input): Promise<Reply | null> {
    if (B.isCancel(text)) return this.drop(p, heard);
    if (p.type === "confirm") {
      const yn = B.yesNo(text);
      if (yn === "yes") return this.execute(p, heard);
      if (yn === "no") return this.drop(p, heard);
      if (B.words(text).length <= 2) {
        this.talk.pending = p;
        return reply("confirm", heard, "হ্যাঁ অথবা না বলুন।", { turn: p.turn.id, code: p.turn.code, title: this.cmd(p.turn.code)?.title, listen: true });
      }
      return null;
    }
    if (p.type === "choose") {
      if (p.options.length === 1) {
        const yn = B.yesNo(text);
        if (yn === "yes") return this.chosen(p, p.options[0].value, heard, input);
        if (yn === "no") return this.drop(p, heard);
      }
      let i = B.words(text).length <= 4 ? B.choiceOf(text, p.options.length) : null;
      if (i === null) {
        const named = p.options.filter((o) => o.name);
        const hit = B.matchNames(text, named, (o) => ({ name: o.name! }));
        if (hit.length === 1) i = p.options.indexOf(hit[0]);
      }
      if (i !== null) return this.chosen(p, p.options[i].value, heard, input);
      if (p.tries >= 1) return null;
      this.talk.pending = { ...p, tries: p.tries + 1 };
      return reply("choose", heard, "নম্বরটা বলুন, যেমন এক বা দুই।", { turn: p.turn.id, code: p.turn.code, options: p.options.map(({ label, value }) => ({ label, value })), listen: true });
    }
    const got = await this.fill(p.field, text);
    if (!got) {
      if (p.tries >= 1 || B.words(text).length > 5) return null;
      this.talk.pending = { ...p, tries: p.tries + 1 };
      return reply("ask", heard, SORRY, { turn: p.turn.id, code: p.turn.code, listen: true });
    }
    const turn = { ...p.turn, at: this.now(), slots: { ...p.turn.slots, ...got.slots }, picked: { ...p.turn.picked, ...got.picked } };
    return this.perform(turn, heard, input, undefined, p.tries + 1);
  }

  private async fill(field: string, text: string): Promise<{ slots: Slots; picked?: Record<string, string> } | null> {
    const ns = B.numbersIn(text);
    const one = (min: number, max: number) => {
      const v = ns.length ? B.intOf(ns[0].n, min, max) : null;
      return v === null ? null : { slots: { [field]: String(v) } };
    };
    if (field === "age") return one(0, 120);
    if (field === "amount") return one(1, 1_000_000);
    if (field === "date") {
      let day = B.dateIn(text, this.d.today);
      if (!day) day = (await this.extract(["date"], text)).date ?? null;
      return day ? { slots: { date: day }, picked: { date: day } } : null;
    }
    if (field === "vitals") {
      const bp = B.bpOf(text);
      if (bp) return { slots: { bp, ...(ns[2] ? { pulse: String(ns[2].n) } : {}) } };
      return ns.length === 1 && B.intOf(ns[0].n, 30, 250) ? { slots: { pulse: String(ns[0].n) } } : null;
    }
    if (field === "patient") {
      if (ns.length && /নম্বর|নাম্বার|সিরিয়াল/.test(text)) return { slots: { serial: String(ns[0].n), patient: "" } };
      const bare = B.words(text).filter((w) => !["নাম", "হলো", "হল", "হচ্ছে", "তার", "ওর", "রোগীর"].includes(w)).join(" ");
      if (B.words(bare).length > 4) {
        const got = await this.extract(["patient"], text);
        return got.patient ? { slots: got } : null;
      }
      return B.cleanName(bare) ? { slots: { patient: bare } } : null;
    }
    if (field === "medicine") {
      const got = await this.extract(["medicine"], text);
      return got.medicine ? { slots: ground("add_medicine", ["medicine", "strength"], text, got) } : null;
    }
    if (field === "chamber") {
      const name = B.chamberNameIn(text) || B.cleanName(text);
      return name ? { slots: { chamber: name } } : null;
    }
    if (field === "page") {
      const page = B.pageIn(text);
      return page ? { slots: { page: page.id } } : null;
    }
    if (field === "section") {
      const section = B.rxSectionOf(text);
      return section ? { slots: { section: section.id } } : null;
    }
    if (field === "text") {
      const line = text.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
      return line.length > 1 ? { slots: { text: line } } : null;
    }
    return null;
  }

  private chosen(p: Extract<Pending, { type: "choose" }>, value: string, heard: string, input: Input) {
    const turn = { ...p.turn, at: this.now(), picked: { ...p.turn.picked, [p.field]: value } };
    if (p.field === "medicine" && turn.slots.medicine) this.learn("habit", `med:${turn.slots.medicine.toLowerCase()}`, value, 2);
    return this.perform(turn, heard, input);
  }

  private async extract(fields: string[], text: string): Promise<Slots> {
    try {
      const r = await this.d.think("understand", { role: this.who.role, text, fields, today: this.d.today });
      return cleanSlots(r.slots, fields);
    } catch (e) {
      if (e instanceof EngineDown) return {};
      throw e;
    }
  }

  private async fresh(text: string, heard: string, input: Input): Promise<Reply> {
    const note = noteIn(text);
    if (note) {
      this.learn("note", note, note, 5);
      return reply("done", heard, "মনে রাখলাম।");
    }
    if (asksNotes(text)) {
      const notes = this.of("note").map((m) => m.value);
      return reply("done", heard, notes.length ? `আপনি মনে রাখতে বলেছিলেন: ${notes.slice(0, 5).join("। ")}।` : "আপনি এখনো কিছু মনে রাখতে বলেননি।", { items: notes });
    }

    const allowed = (code: string) => !!this.cmd(code);
    const known = recall(text, this.of("phrase"), allowed, this.now());
    let cmd: VoiceCommand | null = null;
    let slots: Slots = {};
    let source: Reply["source"] = "model";
    let shape: string | undefined;

    const pad = { lists: input.lists, forms: input.forms };
    const panel = this.who.role === "doctor" ? B.doctorPanel(text, pad) : this.who.role === "assistant" ? B.queueBreakTalk(text) : null;
    if (panel && "refuse" in panel) return reply("done", heard, panel.refuse);
    const example = commandsFor(this.who.role).find((c) => c.examples.some((e) => B.fold(B.norm(e)) === B.fold(B.norm(text))));
    if (panel && "code" in panel && this.cmd(panel.code)) {
      cmd = this.cmd(panel.code);
      slots = panel.slots;
      source = "example";
    } else if (known.sure || example) {
      cmd = this.cmd(known.sure?.code) ?? example!;
      source = known.sure ? "memory" : "example";
      shape = known.sure?.key;
      const need = toAsk(cmd.slots, text, this.d.today);
      if (need.length) slots = await this.extract(need, text);
      if (known.sure?.gap && !slots.patient && cmd.slots.includes("patient")) slots.patient = known.sure.gap;
    } else {
      try {
        const every = [...new Set(commandsFor(this.who.role).flatMap((c) => c.slots))];
        const wanted = new Set(toAsk(every, text, this.d.today));
        const r = await this.d.think("understand", { role: this.who.role, text, hints: known.hints, today: this.d.today, skip: every.filter((s) => !wanted.has(s)) });
        cmd = this.cmd(r.code);
        if (cmd) slots = cleanSlots(r.slots, cmd.slots);
      } catch (e) {
        if (!(e instanceof EngineDown)) throw e;
        cmd = this.closest(text);
        if (!cmd) return reply("unknown", heard, e.busy ? "এখন একটু ব্যস্ত আছি। একটু পরে বলুন।" : "এই মুহূর্তে কথাটা বুঝতে পারছি না। একটু পরে চেষ্টা করুন।");
        source = "example";
      }
    }
    if (cmd && source !== "example" && !B.saidFits(cmd.code, text)) cmd = null;
    if (!cmd) return this.unknown(text, heard);
    slots = ground(cmd.code, cmd.slots, text, slots, { lists: input.lists, forms: input.forms });

    const turn: Turn = { id: randomUUID(), code: cmd.code, shape: shape ?? (await this.shape(cmd, text, slots)), heard: text, slots, picked: {}, learned: 0, at: this.now() };
    const missed = this.talk.missed;
    this.talk.missed = undefined;
    if (missed && this.now() - missed.at < RETRY_MS) {
      const first = await this.shape(cmd, missed.text, slots);
      // Said again in other words: a weak link, trusted only after it happens again.
      if (first && first !== turn.shape && (!cmd.slots.includes("patient") || first.includes(NAME) || !slots.patient)) this.learn("phrase", first, cmd.code, GAIN.retried);
    }
    return this.perform(turn, heard, input, source);
  }

  /** Without the model, only sentences close to a built-in example are understood. */
  private closest(text: string): VoiceCommand | null {
    const s = shapeOf(text);
    let best: { c: VoiceCommand; v: number } | null = null;
    for (const c of commandsFor(this.who.role)) {
      if (c.slots.some((f) => !["date", "period"].includes(f))) continue;
      for (const e of c.examples) {
        const v = shapeScore(s, shapeOf(e));
        if (v >= 0.7 && (!best || v > best.v)) best = { c, v };
      }
    }
    return best?.c ?? null;
  }

  /** The sentence without names and numbers, or null when something private may be left in it. */
  private async shape(cmd: VoiceCommand | null, text: string, slots: Slots): Promise<string | null> {
    const names = [slots.patient, slots.person, slots.chamber].map((s) => B.fullName(B.cleanName(s), text)).filter(Boolean);
    const things = [slots.test].filter(Boolean) as string[];
    if (cmd?.code === "add_medicine" || cmd?.code === "add_rx_item" || cmd?.code === "remove_rx_item" || cmd?.code === "edit_rx_item") return null; // clinical lines: nothing safe or useful to keep
    let shape = shapeOf(text, { names, things });
    if (names.length && !shape.includes(NAME)) return null;
    const hidden = await this.strayNames(shape);
    if (hidden.length) {
      if (!cmd || cmd.slots.includes("patient") || cmd.slots.includes("person")) shape = shapeOf(text, { names: [...names, ...hidden], things });
      else return null;
    }
    return learnable(shape) ? shape : null;
  }

  /** Words that look like one of this user's patients. */
  private async strayNames(shape: string): Promise<string[]> {
    const common = commonWords();
    const odd = shape.split(" ").filter((w) => w.length >= 3 && w !== NAME && !common.has(B.fold(w)) && !GENERIC.has(B.fold(w)));
    if (!odd.length) return [];
    const people = await this.patients();
    const index = new Set<string>();
    for (const p of people) for (const w of B.words(`${p.name} ${p.nameBn ?? ""}`)) index.add(w);
    const bangla = new Set<string>();
    for (const w of index) {
      const k = /[a-z]/.test(w) ? knownWord(w) : w;
      if (k) bangla.add(B.fold(k));
    }
    return odd.filter((w) => [w, w.replace(/(কে|য়ের|ের|র)$/, "")].some((s) => s.length >= 2 && (bangla.has(B.fold(s)) || index.has(s))));
  }

  private async unknown(text: string, heard: string): Promise<Reply> {
    this.talk.missed = { text, at: this.now() };
    const shape = await this.shape(null, text, {});
    if (shape) this.learn("unknown", shape, "", 1);
    // A clinic instruction that was not understood must not turn into a medical chat.
    if (B.clinicOrder(text)) return reply("unknown", heard, "এই কথাটা কাজ হিসেবে ধরতে পারিনি। আরেকবার বলুন।", { listen: true });
    let free = "";
    try {
      const r = await this.d.think("reply", { text, notes: this.of("note").slice(0, 10).map((m) => m.value) });
      free = typeof r.text === "string" ? r.text.trim().slice(0, 500) : "";
    } catch (e) {
      if (!(e instanceof EngineDown)) throw e;
    }
    return reply("unknown", heard, free || SORRY, { listen: !free });
  }

  private ctx(turn: Turn, input: Input): Ctx {
    const recent = this.talk.focus && this.now() - this.talk.focus.at < 180_000 ? this.talk.focus.id : null;
    return {
      api: this.d.api, role: this.who.role, user: this.who, today: this.d.today, text: turn.heard,
      chamberId: input.chamberId || null,
      focus: input.editor ? input.patientId || null : input.patientId || recent,
      editor: !!input.editor && this.who.role === "doctor",
      pad: { lists: input.lists, forms: input.forms },
      slots: turn.slots, picked: { ...turn.picked },
      patients: this.patients, patient: this.d.patient, brands: this.d.brands,
      habit: async (key) => this.of("habit").find((h) => h.key === key)?.value ?? null,
    };
  }

  private async perform(turn: Turn, heard: string, input: Input, source?: Reply["source"], tries = 0): Promise<Reply> {
    const out = await act(turn.code, this.ctx(turn, input));
    return { ...this.show(turn, heard, out, tries), source };
  }

  private async execute(p: Extract<Pending, { type: "confirm" }>, heard: string): Promise<Reply> {
    if (!this.cmd(p.plan.code) || !(await this.d.talks.once(p.turn.id))) return reply("done", heard, "কাজটি আগেই করা হয়েছে।");
    const out = await run(p.plan, { api: this.d.api });
    return this.show(p.turn, heard, out, 0, GAIN.confirmed);
  }

  private show(turn: Turn, heard: string, out: Outcome, tries = 0, gain: number = GAIN.accepted): Reply {
    const base = { turn: turn.id, code: turn.code, title: this.cmd(turn.code)?.title };
    if ("patient" in out && out.patient) this.talk.focus = { id: out.patient.id, at: this.now() };
    if (out.kind === "confirm") {
      this.talk.pending = { type: "confirm", turn, plan: out.plan };
      return reply("confirm", heard, out.reply, { ...base, listen: true });
    }
    if (out.kind === "ask") {
      this.talk.pending = { type: "ask", turn, field: out.field, tries: Math.min(tries, 1) };
      return reply("ask", heard, out.reply, { ...base, listen: true });
    }
    if (out.kind === "choose") {
      this.talk.pending = { type: "choose", turn, field: out.field, options: out.options, tries: 0 };
      return reply("choose", heard, out.reply, { ...base, listen: true, options: out.options.map(({ label, value }) => ({ label, value })) });
    }
    // Built-in examples are known already.
    const good = out.ok !== false && !this.cmd(turn.code)?.examples.some((e) => B.fold(B.norm(e)) === B.fold(B.norm(turn.heard)));
    if (good && turn.shape) this.learn("phrase", turn.shape, turn.code, gain);
    this.talk.last = { ...turn, learned: good && turn.shape ? gain : 0 };
    return reply("done", heard, out.reply, { ...base, items: out.items, changed: out.changed, client: out.client });
  }

  /** The user says what they meant, or corrects a misheard word. */
  async teach(input: { turn?: string; code?: string; wrong?: boolean; heard?: string; meant?: string }): Promise<boolean> {
    [this.mem, this.talk] = await Promise.all([this.d.memory.list(this.who.id), this.d.talks.get(this.who.id).then((t) => t ?? {})]);
    let done = false;
    if (input.heard && input.meant) {
      const a = B.words(input.heard), b = B.words(input.meant);
      if (a.length === b.length) {
        const names = new Set(await this.strayNames(b.join(" ")));
        a.forEach((w, i) => {
          if (names.has(b[i])) return;
          // Names and numbers are not pronunciation habits.
          if (w !== b[i] && w.length > 1 && !B.numbersIn(w).length && !B.numbersIn(b[i]).length && B.likeness(w, b[i]) >= 0.3 && !commonWords().has(B.fold(w))) {
            this.learn("fix", w, b[i], 3);
            done = true;
          }
        });
      }
    } else {
      const last = this.talk.last && (!input.turn || this.talk.last.id === input.turn) ? this.talk.last : null;
      const cmd = this.cmd(input.code);
      if (last && (input.wrong || cmd)) {
        if (last.shape && last.code !== cmd?.code) this.learn("phrase", last.shape, last.code, GAIN.rejected);
        if (cmd) {
          const shape = last.shape ?? (await this.shape(cmd, last.heard, last.slots));
          if (shape) this.learn("phrase", shape, cmd.code, GAIN.corrected);
        }
        this.talk.last = undefined;
        done = true;
      } else if (cmd && this.talk.missed) {
        const shape = await this.shape(cmd, this.talk.missed.text, {});
        if (shape) {
          this.learn("phrase", shape, cmd.code, GAIN.corrected);
          const old = this.of("unknown").find((u) => u.key === shape);
          if (old) this.later.push(() => this.d.memory.forget(this.who.id, old.id));
          done = true;
        }
        this.talk.missed = undefined;
      }
    }
    await this.settle(reply("done", "", ""));
    return done;
  }
}

let common: Set<string> | null = null;
/** Words of the built-in examples: ordinary command words, not names. */
function commonWords(): Set<string> {
  if (common) return common;
  common = new Set<string>();
  for (const r of ["doctor", "assistant", "admin"] as const) for (const c of commandsFor(r)) for (const e of c.examples) for (const w of B.words(e)) common.add(B.fold(w));
  for (const w of "রহিম উদ্দিন করিম সালমা বেগম রিনা".split(" ")) common.delete(B.fold(w));
  return common;
}
