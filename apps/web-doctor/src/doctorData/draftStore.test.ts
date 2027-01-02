import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { withDraftOps, type OutboxOp } from "../sync/outboxRules.ts";
import { DraftSession } from "../editor/store/draftSession.ts";
import { DRAFT_MS, DraftStore, sameContent, type DraftRecord, type DraftView } from "./draftStore.ts";

const patient = { id: "p1", name: "Karim" } as any;
const rx = (...labels: string[]) => ({ schemaVersion: 2, cc: labels.map((label) => ({ label })), dx: [], rx: [] }) as any;
const text = (d: { content: any }) => d.content.cc.map((c: any) => c.label).join(",");
const texts = (s: DraftStore) => s.list().map(text).sort();

let n = 0;
const uuid = () => `u${++n}`;
const live: DraftStore[] = [];
afterEach(() => live.splice(0).forEach((s) => s.stop()));

/** Mirrors apps/api/src/rx-drafts/draft-rules.ts. */
function server() {
  const s = { now: Date.parse("2026-12-30T10:00:00Z"), rev: 0, rows: new Map<string, any>() };
  const apply = (op: OutboxOp) => {
    const p = op.payload as any;
    const rows = [...s.rows.values()];
    const seen = rows.find((r) => r.history.includes(p.version));
    if (seen) return { version: p.version, applied: true, serverId: seen.id };
    const base = rows.find((r) => p.bases.includes(r.version));
    const same = s.rows.get(p.id);
    const del = op.type === "rxDraft.delete";
    if (!base && same && del) return { version: p.version, applied: false, serverId: same.id };
    const target = base ?? (same ? undefined : { id: p.id, history: [] });
    const id = target?.id ?? p.forkId;
    s.rows.set(id, {
      id, patientId: p.patientId, version: p.version, savedAt: p.updatedAt, rev: ++s.rev,
      history: [p.version, ...p.bases, ...(target?.history ?? [])],
      ...(del ? { deleted: true } : { content: p.content, kept: p.kept, saved: p.saved, patient }),
    });
    return { version: p.version, applied: true, serverId: id };
  };
  const page = (since: number) => {
    const rows = [...s.rows.values()].filter((r) => r.rev > since && (since > 0 || !r.deleted)).sort((a, b) => a.rev - b.rev);
    return { rev: rows.at(-1)?.rev ?? since, hasMore: false, serverTime: new Date(s.now).toISOString(), drafts: structuredClone(rows) };
  };
  return Object.assign(s, { apply, page });
}

async function device(s: ReturnType<typeof server>, disk = { records: new Map<string, DraftRecord>(), rev: 0, journal: [] as DraftRecord[] }) {
  const d = { online: true, outbox: [] as OutboxOp[], disk, hang: false, skew: 0 };
  const store = new DraftStore({
    load: async () => ({ records: structuredClone([...disk.records.values()]), rev: disk.rev }),
    save: async (put, remove, rev) => {
      if (d.hang) return new Promise(() => {});
      put.forEach((r) => disk.records.set(r.id, structuredClone(r)));
      remove.forEach((id) => disk.records.delete(id));
      disk.rev = rev;
      return true;
    },
    journal: { read: () => disk.journal, write: (r) => void (disk.journal = structuredClone(r)) },
    send: (ops) => void (d.outbox = withDraftOps(d.outbox, ops.map((o) => ({ ...o, id: uuid(), createdAt: "" })))),
    queued: (id) => d.outbox.find((o) => o.payload.id === id)?.payload.version as string | undefined,
    fetch: async (since) => {
      if (!d.online) throw new Error("offline");
      return s.page(since);
    },
    online: () => d.online,
    now: () => s.now + d.skew,
    uuid,
  });
  live.push(store);
  await store.ready();
  const push = () => {
    store.upload();
    const acks = d.outbox.map(s.apply);
    d.outbox = [];
    store.ack(acks);
  };
  const sync = async () => {
    push();
    await store.pull();
  };
  const write = (label: string, id: string | null = null, kept = false) => {
    s.now += 1000;
    return store.put(id, { patient, content: rx(label), kept }).draft;
  };
  return Object.assign(d, { store, push, sync, write });
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("draft sync", () => {
  it("carries a draft, its edits and its deletion to another device", async () => {
    const s = server();
    const [a, b] = [await device(s), await device(s)];
    const d = a.write("Fever", null, true);
    await a.sync();
    await b.sync();
    assert.deepEqual(texts(b.store), ["Fever"]);
    assert.equal(b.store.list()[0].kept, true);
    b.write("Cough", d.id);
    await b.sync();
    await a.sync();
    assert.deepEqual(texts(a.store), ["Cough"]);
    await a.store.remove(d.id);
    await a.sync();
    await b.sync();
    assert.deepEqual(texts(b.store), []);
  });

  it("brings drafts back after browser data is cleared", async () => {
    const s = server();
    const a = await device(s);
    a.write("Fever");
    await a.sync();
    const fresh = await device(s);
    await fresh.store.pull();
    assert.deepEqual(texts(fresh.store), ["Fever"]);
  });

  it("queues offline edits as one op and sends them later, even after a restart", async () => {
    const s = server();
    const a = await device(s);
    a.online = false;
    const d = a.write("One");
    a.write("Two", d.id);
    a.write("Three", d.id);
    assert.equal(a.outbox.length, 1);
    await tick();
    const again = await device(s, a.disk);
    assert.equal(again.store.list()[0].waiting, true);
    again.store.prepare(false);
    assert.equal(again.outbox.length, 1);
    await again.sync();
    const b = await device(s);
    await b.sync();
    assert.deepEqual(texts(b.store), ["Three"]);
  });

  it("waits briefly before uploading online autosaves", async () => {
    const a = await device(server());
    a.write("Fever");
    a.store.prepare(false);
    assert.equal(a.outbox.length, 0);
    a.store.prepare(true);
    assert.equal(a.outbox.length, 1);
  });

  it("keeps both versions when two devices edit the same draft", async () => {
    for (const pullFirst of [false, true]) {
      const s = server();
      const [a, b] = [await device(s), await device(s)];
      const d = a.write("Base");
      await a.sync();
      await b.sync();
      a.write("From A", d.id);
      b.online = false;
      b.write("From B", d.id);
      await a.sync();
      b.online = true;
      if (pullFirst) await b.store.pull();
      await b.sync();
      b.write("From B again", d.id);
      await b.sync();
      await a.sync();
      assert.deepEqual(texts(a.store), ["From A", "From B again"]);
      assert.deepEqual(texts(b.store), ["From A", "From B again"]);
    }
  });

  it("does not lose an edit when the other device deleted the draft", async () => {
    const s = server();
    const [a, b] = [await device(s), await device(s)];
    const d = a.write("Base");
    await a.sync();
    await b.sync();
    await a.store.remove(d.id);
    await a.sync();
    b.write("Edited", d.id);
    await b.sync();
    await a.sync();
    assert.deepEqual(texts(a.store), ["Edited"]);
  });

  it("shows the other device's edit when a delete came too late", async () => {
    const s = server();
    const [a, b] = [await device(s), await device(s)];
    const d = a.write("Base");
    await a.sync();
    await b.sync();
    a.write("Edited", d.id);
    await a.sync();
    await b.store.remove(d.id);
    await b.sync();
    assert.deepEqual(texts(b.store), ["Edited"]);
  });

  it("handles an edit made while a push is on its way, and a lost answer", async () => {
    const s = server();
    const a = await device(s);
    const d = a.write("One");
    a.store.upload();
    s.apply(a.outbox[0]);
    a.outbox = [];
    a.write("Two", d.id);
    await a.store.pull();
    await a.sync();
    assert.equal(s.rows.size, 1);
    assert.deepEqual(texts(a.store), ["Two"]);
    assert.equal(a.store.waiting, 0);
  });

  it("ignores a pull answered from before a push", async () => {
    const s = server();
    const a = await device(s);
    const t = a.store.ticket();
    const old = s.page(0);
    a.write("New");
    a.push();
    assert.equal(await a.store.receive(old, t), false);
    assert.deepEqual(texts(a.store), ["New"]);
  });

  it("recovers writing saved just as the page closed", async () => {
    const s = server();
    const a = await device(s);
    a.hang = true;
    a.write("Last words");
    const again = await device(s, a.disk);
    assert.deepEqual(texts(again.store), ["Last words"]);
  });

  it("drops drafts older than 14 days on any read", async () => {
    const s = server();
    const a = await device(s);
    const d = a.write("Old");
    s.now += DRAFT_MS + 1;
    assert.equal(a.store.get(d.id), null);
    assert.deepEqual(a.store.forPatient("p1"), []);
    await tick();
    assert.equal(a.disk.records.size, 0);
  });

  it("uploads drafts kept before syncing existed", async () => {
    const s = server();
    const old = { id: "p1", patient, content: rx("Legacy"), savedAt: new Date(s.now).toISOString() } as any;
    const a = await device(s, { records: new Map([["p1", old]]), rev: 0, journal: [] });
    await a.sync();
    assert.equal(s.rows.size, 1);
    assert.equal(a.store.waiting, 0);
  });

  it("compares content regardless of key order", () => {
    assert.ok(sameContent({ a: 1, b: [{ c: 2, d: 3 }] }, { b: [{ d: 3, c: 2 }], a: 1, e: undefined }));
  });
});

async function editor(s = server()) {
  const dev = await device(s);
  const st = { content: rx(), saved: null as any, view: {} as DraftView, notes: [] as string[] };
  const session = new DraftSession({
    store: dev.store,
    pad: { read: () => ({ content: st.content, writing: st.content.cc.length > 0 }), write: (c) => void (st.content = c) },
    saved: { get: () => st.saved, set: (v) => void (st.saved = v) },
    show: (v) => void (st.view = v),
    refresh: () => dev.store.pull(),
    notify: (t) => st.notes.push(t),
  });
  session.listen();
  const type = (...l: string[]) => {
    s.now += 1000;
    st.content = rx(...l);
    session.touch();
  };
  const reopen = async (opts = {}) => {
    session.leave();
    st.content = rx();
    st.saved = null;
    await session.begin(patient, opts);
  };
  return { s, dev, st, session, type, reopen };
}

describe("drafts in the editor", () => {
  it("saves an edit made just before leaving", async () => {
    const e = await editor();
    await e.session.begin(patient);
    e.type("Quick");
    assert.equal(e.session.leave(), true);
    assert.deepEqual(texts(e.dev.store), ["Quick"]);
    assert.equal(e.dev.outbox.length, 1);
  });

  it("keeps new writing beside an offered draft", async () => {
    const e = await editor();
    e.dev.write("Earlier");
    await e.reopen();
    assert.equal(text(e.st.view.offer!), "Earlier");
    e.type("New");
    e.session.flush();
    assert.deepEqual(texts(e.dev.store), ["Earlier", "New"]);
    e.session.leave();
    assert.deepEqual(texts(e.dev.store), ["Earlier", "New"]);
  });

  it("sets current writing aside on Restore", async () => {
    const e = await editor();
    const old = e.dev.write("Earlier");
    await e.reopen();
    e.type("New");
    e.session.open(old.id);
    assert.equal(text(e.st), "Earlier");
    assert.equal(text(e.st.view.offer!), "New");
    e.session.flush();
    assert.deepEqual(texts(e.dev.store), ["Earlier", "New"]);
  });

  it("replaces the earlier draft only when asked", async () => {
    const e = await editor();
    const old = e.dev.write("Earlier", null, true);
    await e.reopen();
    e.type("New");
    await e.session.save();
    assert.equal(e.dev.store.list().length, 2);
    await e.session.save(old.id);
    assert.deepEqual(texts(e.dev.store), ["New"]);
    assert.equal(e.st.view.kept, true);
  });

  it("restores a draft without the link of a prescription signed meanwhile", async () => {
    const e = await editor();
    const old = e.dev.write("Earlier", null, true);
    await e.reopen();
    e.type("Other");
    e.session.flush();
    e.st.saved = { id: "rx9", authoredOn: "", snapshot: JSON.stringify(e.st.content) };
    e.session.signed();
    assert.deepEqual(texts(e.dev.store), ["Earlier"]);
    e.session.open(old.id);
    assert.equal(e.st.saved, null);
  });

  it("still autosaves writing added while the save was on its way", async (t) => {
    const e = await editor();
    await e.session.begin(patient);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    e.type("A", "B");
    e.st.saved = { id: "rx1", authoredOn: "", snapshot: JSON.stringify(rx("A")) };
    e.session.signed();
    t.mock.timers.tick(1000);
    assert.ok(e.session.activeId);
    e.session.leave();
  });

  it("gives the pad a new id only when it is handed to another prescription", async () => {
    const e = await editor();
    await e.session.begin(patient);
    const id = e.session.padId;
    e.type("A");
    e.session.flush();
    assert.equal(e.session.padId, id);
    e.session.blank();
    assert.notEqual(e.session.padId, id);
    const next = e.session.padId;
    await e.reopen();
    assert.notEqual(e.session.padId, next);
  });

  it("keeps a draft's own link to a signed prescription", async () => {
    const e = await editor();
    const saved = { id: "rx1", authoredOn: "", snapshot: JSON.stringify(rx("A")) };
    const d = e.dev.store.put(null, { patient, content: rx("A", "B"), saved }).draft;
    await e.reopen({ open: d.id });
    assert.equal(e.st.saved.id, "rx1");
  });

  it("does not overwrite or duplicate an untouched copied prescription", async () => {
    const e = await editor();
    e.dev.write("Earlier");
    e.st.content = rx("Copy");
    await e.session.begin(patient, { copied: true });
    e.session.flush();
    assert.deepEqual(texts(e.dev.store), ["Earlier"]);
    e.session.discard();
    assert.deepEqual(texts(e.dev.store), ["Copy"]);
  });

  it("New prescription keeps saved drafts and drops the rest", async () => {
    const e = await editor();
    await e.session.begin(patient);
    e.type("Scratch");
    e.session.flush();
    e.session.abandon();
    assert.equal(e.dev.store.list().length, 0);
    await e.reopen();
    e.type("Keep");
    await e.session.save();
    e.type("Keep", "More");
    e.session.abandon();
    assert.deepEqual(texts(e.dev.store), ["Keep,More"]);
  });

  it("offers a draft that arrives from another device", async () => {
    const e = await editor();
    await e.session.begin(patient);
    const other = await device(e.s);
    other.write("Elsewhere");
    await other.sync();
    await e.dev.sync();
    assert.equal(text(e.st.view.offer!), "Elsewhere");
  });

  it("does not overwrite a change from another device to the open draft", async () => {
    const e = await editor();
    await e.session.begin(patient);
    e.type("Mine");
    e.session.flush(true);
    await e.dev.sync();
    const other = await device(e.s);
    await other.sync();
    other.write("Theirs", other.store.list()[0].id);
    await other.sync();
    await e.dev.sync();
    assert.equal(text(e.st), "Mine");
    assert.equal(text(e.st.view.offer!), "Theirs");
    e.type("Mine", "More");
    e.session.leave();
    assert.deepEqual(texts(e.dev.store), ["Mine,More", "Theirs"]);
  });

  it("does not bring back a draft finished on another device", async () => {
    const e = await editor();
    await e.session.begin(patient);
    e.type("Mine");
    e.session.flush(true);
    await e.dev.sync();
    const other = await device(e.s);
    await other.sync();
    await other.store.remove(other.store.list()[0].id);
    await other.sync();
    await e.dev.sync();
    assert.equal(e.session.leave(), false);
    assert.equal(e.dev.store.list().length, 0);
  });
});
