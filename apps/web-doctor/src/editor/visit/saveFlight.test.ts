import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { DraftStore } from "../../doctorData/draftStore.ts";
import { DraftSession } from "../store/draftSession.ts";
import type { SavedRx } from "../store/VisitStore.ts";
import { canRepeatLast, startRepeat, withSaved } from "./repeat.ts";
import { flySave, saveInFlight, saveSettled, type FlightDeps } from "./saveFlight.ts";

const karim = { id: "p1", name: "Karim" } as any;
const other = { id: "p2", name: "Rina" } as any;
const rx = (label = "") => ({ schemaVersion: 2, cc: label ? [{ label }] : [], dx: [], rx: [] }) as any;
const saved: SavedRx = { id: "rx1", authoredOn: "2026-12-30", snapshot: JSON.stringify(rx("Fever")) };

const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach((f) => f()));

async function store(online = true) {
  const s = new DraftStore({
    load: async () => ({ records: [], rev: 0 }),
    save: async () => true,
    journal: { read: () => [], write: () => {} },
    send: () => {},
    queued: () => undefined,
    fetch: async () => { throw new Error("offline"); },
    online: () => online,
  });
  cleanup.push(() => s.stop());
  await s.ready();
  return s;
}

function editor(s: DraftStore) {
  const st = { content: rx(), saved: null as SavedRx | null };
  const session = new DraftSession({
    store: s,
    pad: { read: () => ({ content: st.content, writing: st.content.cc.length > 0 }), write: (c) => void (st.content = c) },
    saved: { get: () => st.saved, set: (v) => void (st.saved = v) },
    show: () => {},
    refresh: async () => {},
  });
  const stop = session.listen();
  const close = () => { stop(); session.close(); };
  cleanup.push(close);
  const open = async (p = karim, id?: string) => {
    session.leave();
    st.content = rx();
    st.saved = null;
    await session.begin(p, { open: id });
  };
  const type = (l: string) => { st.content = rx(l); session.touch(); };
  return { st, session, open, type, close };
}

function fly(e: ReturnType<typeof editor>, more: Partial<FlightDeps> = {}) {
  let ok!: () => void;
  let fail!: (err: Error) => void;
  const answer = new Promise<SavedRx>((res, rej) => { ok = () => res(saved); fail = rej; });
  const target = new EventTarget();
  const toasts: string[] = [];
  const alerts: string[] = [];
  const recorded: boolean[] = [];
  const run = flySave({
    patientId: "p1", patientName: "Karim", hold: e.session.hold(e.st.content, karim),
    sign: () => answer, signOffline: () => saved, isNetworkError: (x) => x instanceof TypeError,
    pending: () => false, flushPending: async () => {}, recorded: (_s, off) => void recorded.push(off),
    toast: (t) => void toasts.push(t), alert: (t) => void alerts.push(t), ...more,
  }, target);
  const warns = () => !target.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  return { run, ok, fail, toasts, alerts, recorded, warns };
}

async function writing(online = true) {
  const s = await store(online);
  const e = editor(s);
  await e.open();
  e.type("Fever");
  return { s, e };
}

test("a save on the same pad marks it saved and clears the draft", async () => {
  const { s, e } = await writing();
  const f = fly(e);
  f.ok();
  assert.deepEqual(await f.run, saved);
  assert.equal(e.st.saved?.id, "rx1");
  assert.equal(s.list().length, 0);
});

test("leaving mid-save finishes the save and removes its draft", async () => {
  const { s, e } = await writing();
  const f = fly(e);
  assert.ok(f.warns());
  await e.open(other);
  e.type("Cough");
  e.session.flush();
  assert.ok(f.warns() && saveInFlight("p1"));
  f.ok();
  await saveSettled("p1");
  assert.equal(await f.run, null);
  assert.deepEqual(f.recorded, [false]);
  assert.equal(s.forPatient("p1").length, 0);
  assert.equal(s.forPatient("p2").length, 1);
  assert.equal(e.st.saved, null);
  assert.ok(!f.warns());
});

test("closing the editor mid-save and coming back withdraws the offered draft", async () => {
  const { s, e } = await writing();
  const f = fly(e);
  e.close();
  const again = editor(s);
  await again.open();
  assert.ok(again.session.offer);
  f.ok();
  assert.equal(await f.run, null);
  assert.equal(again.session.offer, null);
  assert.equal(s.list().length, 0);
});

test("a reopened, unchanged draft becomes the saved prescription", async () => {
  const { s, e } = await writing();
  const f = fly(e);
  await e.open(karim, s.list()[0].id);
  f.ok();
  await f.run;
  assert.equal(e.st.saved?.id, "rx1");
  e.session.leave();
  assert.equal(s.list().length, 0);
});

test("edits made after leaving survive and stay linked", async () => {
  const { s, e } = await writing();
  const f = fly(e);
  await e.open(karim, s.list()[0].id);
  e.type("Fever and cough");
  f.ok();
  await f.run;
  assert.equal(s.list()[0].content.cc[0].label, "Fever and cough");
  assert.equal(s.list()[0].saved?.id, "rx1");
  assert.equal(e.st.saved?.id, "rx1");
  e.type("More");
  e.session.leave();
  assert.equal(s.list().length, 1);
});

test("a failure after leaving is reported and keeps the draft", async () => {
  for (const leave of [(e: ReturnType<typeof editor>) => e.open(other), (e: ReturnType<typeof editor>) => e.close(), (e: ReturnType<typeof editor>) => e.session.abandon()]) {
    const { s, e } = await writing();
    const f = fly(e);
    await leave(e);
    f.fail(new Error("Refused"));
    assert.equal(await f.run, null);
    assert.match(f.alerts[0], /Karim.*Refused.*draft/);
    assert.equal(s.forPatient("p1").length, 1);
    assert.ok(!f.warns());
  }
});

test("a failure on the same pad stays a toast", async () => {
  const { s, e } = await writing();
  const f = fly(e);
  f.fail(new Error("Refused"));
  await f.run;
  assert.deepEqual([f.toasts, f.alerts, s.list().length], [["Refused"], [], 1]);
});

test("the offline path clears the draft after leaving too", async () => {
  const { s, e } = await writing(false);
  const f = fly(e);
  await e.open(other);
  f.fail(new TypeError("Failed to fetch"));
  await f.run;
  assert.deepEqual(f.recorded, [true]);
  assert.equal(s.list().length, 0);
});

test("a later step failing does not sign twice", async () => {
  const { e } = await writing();
  let twice = false;
  const f = fly(e, { recorded: () => { throw new TypeError("x"); }, signOffline: () => ((twice = true), saved) });
  f.ok();
  await f.run;
  assert.equal(twice, false);
});

test("leaving before the save was sent still clears its draft", async () => {
  const { s, e } = await writing();
  const spot = e.session.spot();
  await e.open(other);
  e.session.hold(rx("Fever"), karim, spot).done(saved);
  assert.equal(s.list().length, 0);
});

test("repeating starts a new prescription", async () => {
  const { s, e } = await writing();
  e.st.saved = saved;
  e.type("Changed");
  e.session.flush();
  const visit = { patient: karim, lastVisit: {}, get saved() { return e.st.saved; }, setSaved: (v: SavedRx | null) => void (e.st.saved = v) };
  assert.equal(canRepeatLast(visit), false);
  startRepeat(visit, e.session, () => void (e.st.content = rx("Old")));
  e.session.flush();
  assert.equal(e.st.saved, null);
  assert.equal(s.list()[0].saved, undefined);
  assert.equal(canRepeatLast(visit), true);
  const list = withSaved([{ id: "a" }, { id: "b" }] as any, { id: "c" } as any, "a");
  assert.deepEqual(list.map((r) => r.id), ["c", "b"]);
});
