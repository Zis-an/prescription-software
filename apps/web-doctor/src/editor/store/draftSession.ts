/**
 * Drafts around the open prescription: what is autosaved, which earlier
 * drafts are offered, and what happens when another device changes one.
 * Writing on the pad only ever changes the draft it came from, so an offered
 * draft that was not opened is never overwritten or lost.
 */

import type { Patient } from "../../api/types";
import { stableJson, type Draft, type DraftChange, type DraftStore } from "../../doctorData/draftStore.ts";
import type { RxContentV2 } from "../content";
import type { SaveHold } from "../visit/saveFlight";
import type { SavedRx } from "./VisitStore";

export const AUTOSAVE_MS = 800;

export type DraftView = {
  /** The earlier draft offered for Restore or Discard. */
  offer: Draft | null;
  /** How many more drafts wait behind it. */
  more: number;
  checking: boolean;
  kept: boolean;
};

export type SessionDeps = {
  store: DraftStore;
  pad: {
    read(): { content: RxContentV2; writing: boolean };
    write(content: RxContentV2): void;
  };
  saved: { get(): SavedRx | null; set(s: SavedRx | null): void };
  show(view: DraftView): void;
  /** Fetches other devices' drafts. */
  refresh(): Promise<void>;
  /** Tells the doctor something changed elsewhere. */
  notify?(text: string): void;
};

const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

type Hold = {
  store: DraftStore;
  owner: DraftSession;
  pad: number;
  patient: Patient;
  content: RxContentV2;
  key: string;
  previous: SavedRx | null;
  draftId: string | null;
  /** The doctor threw this writing away while it was being saved. */
  dropped: boolean;
};

/** Saves on their way, and the editors open now: a save outlives the editor it started in. */
const holds = new Set<Hold>();
const live = new Set<DraftSession>();

export class DraftSession {
  private deps: SessionDeps;
  private patient: Patient | null = null;
  private gen = 0;
  private padGen = 0;
  private checking = false;
  private lookup: Promise<void> = Promise.resolve();
  /** The draft this pad writes to. */
  private active: { id: string; version?: string } | null = null;
  private kept = false;
  private offers: Draft[] = [];
  /** Pad content that needs no saving: what was loaded, or what the pad started with. */
  private quiet: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private unsub: (() => void) | null = null;
  private copied = false;
  private closed = false;
  private pressed: { padId: number; draftId: string | null } | null = null;

  constructor(deps: SessionDeps) {
    this.deps = deps;
  }

  listen() {
    this.unsub?.();
    this.unsub = this.deps.store.onRemote((c) => this.remote(c));
    this.closed = false;
    live.add(this);
    return () => {
      this.unsub?.();
      this.unsub = null;
      live.delete(this);
    };
  }

  /** The editor is going away: keep what is written. */
  close() {
    this.flush(true);
    this.closed = true;
  }

  private get here(): Hold | undefined {
    for (const h of holds) if (h.owner === this && h.pad === this.padGen) return h;
    return undefined;
  }

  /** True while the prescription on this pad is being saved. */
  get saving() {
    return !!this.here;
  }

  private track(id: string) {
    const h = this.here;
    if (h) h.draftId = id;
    if (this.pressed?.padId === this.padGen) this.pressed.draftId = id;
  }

  get isClosed() {
    return this.closed;
  }

  /** Where the pad stands when Save is pressed, before any question is asked. */
  spot() {
    const spot = { padId: this.padGen, draftId: this.active?.id ?? null, previous: this.deps.saved.get() };
    this.pressed = spot;
    return spot;
  }

  /**
   * A save of `content` starts. The writing is kept as a draft at once, so it
   * is safe wherever the doctor goes, and is cleared once the save succeeds.
   */
  hold(content: RxContentV2, patient: Patient, spot = this.spot()): SaveHold {
    const { store } = this.deps;
    if (this.pressed === spot) this.pressed = null;
    const h: Hold = { store, owner: this, pad: spot.padId, patient: copy(patient), content: copy(content), key: stableJson(content), previous: spot.previous, draftId: spot.draftId, dropped: false };
    holds.add(h);
    if (spot.padId !== this.padGen || this.closed) {
      // Left during the questions before saving.
      h.draftId ??= store.forPatient(patient.id).find((d) => stableJson(d.content) === h.key)?.id ?? null;
    } else if (this.patient && store.isReady) {
      h.draftId = null;
      this.cancel();
      if (!this.active || this.key() !== this.quiet) this.write(false);
      else this.track(this.active.id);
    }
    const left = () => this.closed || this.padGen !== h.pad;
    return {
      left,
      away: left,
      done: (saved) => {
        holds.delete(h);
        if (!left()) {
          this.deps.saved.set(saved);
          this.signed();
        } else this.finishAway(h, saved);
      },
      failed: () => {
        holds.delete(h);
        if (!left()) return this.flush(true);
        if (h.draftId && store.get(h.draftId)) {
          store.upload();
          return true;
        }
        if (h.dropped) return false;
        const { draft } = store.put(null, { patient: h.patient, content: h.content, saved: h.previous }, { now: true });
        for (const s of this.others(h)) {
          if (s.checking) continue;
          s.offers = [draft, ...s.offers];
          s.view();
        }
        return true;
      },
    };
  }

  private others(h: Hold) {
    return [...new Set([this, ...live])].filter((s) => s.deps.store === h.store && !s.closed && s.patient?.id === h.patient.id);
  }

  /** A save succeeded after the doctor left its pad. Newer writing stays, linked to what was saved. */
  private finishAway(h: Hold, saved: SavedRx) {
    const { store } = h;
    if (!h.draftId) return;
    const id = h.draftId;
    const open = this.others(h);
    for (const s of open) if (s.active?.id === id && s.edited) s.flush();
    const d = store.get(id);
    if (!d) return;
    const same = stableJson(d.content) === h.key;
    const next = same ? null : store.put(id, { patient: d.patient, content: d.content, saved, kept: d.kept }, { expect: d.version, now: true }).draft;
    if (same) void store.remove(id, d.version);
    for (const s of open) {
      if (s.active?.id === id) {
        s.deps.saved.set(copy(saved));
        if (next) s.active = { id: next.id, version: next.version };
        else {
          s.active = null;
          s.kept = false;
          s.quiet = null;
        }
      }
      s.offers = next ? s.offers.map((o) => (o.id === id ? next : o)) : s.offers.filter((o) => o.id !== id);
      s.view();
    }
  }

  /** Changes whenever the pad is given over to another visit or prescription. */
  get padId() {
    return this.padGen;
  }

  get activeId() {
    return this.active?.id ?? null;
  }

  get offer() {
    return this.offers[0] ?? null;
  }

  get isKept() {
    return this.kept;
  }

  private view() {
    this.deps.show({ offer: this.offer, more: Math.max(0, this.offers.length - 1), checking: this.checking, kept: this.kept });
  }

  private key() {
    return stableJson(this.deps.pad.read().content);
  }

  private unsaved() {
    const { content, writing } = this.deps.pad.read();
    if (!writing) return false;
    const saved = this.deps.saved.get();
    return !saved || saved.snapshot !== JSON.stringify(content);
  }

  /** True when the pad holds writing the doctor added or changed. */
  get edited() {
    return this.unsaved() && this.key() !== this.quiet;
  }

  private reset(patient: Patient | null) {
    this.cancel();
    this.gen++;
    this.padGen++;
    this.patient = patient ? copy(patient) : null;
    this.active = null;
    this.kept = false;
    this.offers = [];
    this.quiet = null;
    this.copied = false;
    this.checking = !!patient;
    this.view();
  }

  /**
   * A patient was opened. Call after the pad has its starting content.
   * `open` puts that draft straight on the pad; `copied` says the pad holds a copied past prescription.
   */
  begin(patient: Patient, opts: { open?: string; copied?: boolean } = {}): Promise<void> {
    this.reset(patient);
    this.copied = !!opts.copied;
    const start = this.key();
    const gen = this.gen;
    const { store } = this.deps;
    const fetched = this.deps.refresh().catch(() => undefined);
    this.lookup = (async () => {
      await store.ready();
      // A draft on this device is offered at once; otherwise other devices get a moment to answer.
      if (!store.forPatient(patient.id).length) await fetched;
      if (gen !== this.gen) return;
      this.checking = false;
      const found = store.forPatient(patient.id);
      const chosen = opts.open ? found.find((d) => d.id === opts.open) : undefined;
      if (chosen) {
        this.offers = found.filter((d) => d.id !== chosen.id);
        this.load(chosen);
      } else {
        const same = found.find((d) => stableJson(d.content) === this.key());
        if (same) this.adopt(same);
        this.offers = found.filter((d) => d !== same);
        // A copied prescription beside an offered draft is kept only once the doctor changes it.
        if (this.copied && this.offers.length && !same) this.quiet = start;
        this.view();
      }
      this.flush();
    })();
    return this.lookup;
  }

  /** Resolves once this patient's drafts are known. */
  settled() {
    return this.lookup;
  }

  private adopt(d: Draft) {
    this.active = { id: d.id, version: d.version };
    this.kept = !!d.kept;
    this.deps.saved.set(d.saved ? copy(d.saved) : null);
    this.quiet = this.key();
    this.track(d.id);
  }

  private load(d: Draft) {
    this.padGen++;
    this.deps.pad.write(copy(d.content));
    // Always the draft's own link, or none: never the prescription that was on the pad before.
    this.adopt(d);
    this.copied = false;
    this.view();
  }

  /** The pad changed. */
  touch() {
    if (!this.patient) return;
    this.cancel();
    this.timer = setTimeout(() => this.flush(), AUTOSAVE_MS);
  }

  private cancel() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private write(now: boolean, keep = false) {
    const { content } = this.deps.pad.read();
    const res = this.deps.store.put(
      this.active?.id ?? null,
      { patient: this.patient!, content, saved: this.deps.saved.get(), kept: keep || this.kept },
      { expect: this.active?.version, now },
    );
    this.active = { id: res.draft.id, version: res.draft.version };
    this.track(res.draft.id);
    this.kept = !!res.draft.kept;
    this.quiet = stableJson(content);
    this.view();
    return res;
  }

  /** Saves pending writing now. True when the pad's writing is kept as a draft. */
  flush(now = false): boolean {
    this.cancel();
    if (!this.patient) return false;
    if (this.checking) {
      // Left before the lookup ended: keep the writing as a draft of its own.
      if (now && this.unsaved() && this.deps.store.isReady) {
        this.write(true);
        return true;
      }
      return false;
    }
    if (this.unsaved()) {
      if (this.key() !== this.quiet) this.write(now);
      else if (now) this.deps.store.upload();
      return !!this.active;
    }
    if (this.active && !this.kept) {
      void this.deps.store.remove(this.active.id, this.active.version);
      this.active = null;
      this.quiet = null;
    }
    return false;
  }

  /** The patient is being closed. */
  leave(): boolean {
    const kept = this.flush(true);
    this.deps.store.upload();
    this.reset(null);
    return kept;
  }

  /** New prescription: a draft saved with Save draft stays, other writing on the pad goes. */
  abandon() {
    // A save on its way may still fail: its draft stays until the answer is in.
    if (this.kept || this.here) this.flush(true);
    else if (this.active) void this.deps.store.remove(this.active.id, this.active.version);
    this.deps.store.upload();
    this.reset(null);
  }

  /** The pad was emptied on purpose. */
  blank() {
    this.cancel();
    this.dropHold();
    this.padGen++;
    if (this.active && !this.kept) void this.deps.store.remove(this.active.id, this.active.version);
    this.active = null;
    this.kept = false;
    this.quiet = null;
    this.copied = false;
    this.view();
  }

  private dropHold() {
    const h = this.here;
    if (h) h.dropped = true;
  }

  /** A past prescription was copied over the pad. */
  replaced() {
    this.cancel();
    this.dropHold();
    this.padGen++;
    if (this.active) {
      const d = this.deps.store.get(this.active.id);
      if (this.kept && d) this.offers = [d, ...this.offers.filter((o) => o.id !== d.id)];
      else void this.deps.store.remove(this.active.id, this.active.version);
    }
    this.active = null;
    this.kept = false;
    this.copied = true;
    this.quiet = this.offers.length ? this.key() : null;
    this.view();
    this.touch();
  }

  /** Puts a draft of this patient on the pad. Writing already there stays as another draft. */
  open(id: string, opts: { dropCurrent?: boolean } = {}): Draft | null {
    const d = this.deps.store.get(id);
    if (!d || !this.patient || d.patient.id !== this.patient.id) return null;
    if (this.active?.id === id && !this.edited) return d;
    let parked: Draft | null = null;
    if (opts.dropCurrent) {
      this.cancel();
      if (this.active?.id !== id) this.dropHold();
      if (this.active && this.active.id !== id && !this.kept) void this.deps.store.remove(this.active.id, this.active.version);
    } else if (this.active?.id !== id && this.flush(true) && this.active) {
      parked = this.deps.store.get(this.active.id);
    }
    this.offers = [...this.offers.filter((o) => o.id !== id && o.id !== parked?.id), ...(parked ? [parked] : [])];
    this.load(d);
    return d;
  }

  /** True when opening another draft would set aside writing that is on the pad. */
  get holdsWriting() {
    return this.unsaved() && (!!this.active || this.edited);
  }

  discard(id = this.offer?.id) {
    if (!id) return;
    const d = this.offers.find((o) => o.id === id);
    if (d) void this.deps.store.remove(id, d.version);
    else void this.deps.store.remove(id);
    this.forget(id);
  }

  /** The draft was deleted from the list. */
  forget(id: string) {
    this.offers = this.offers.filter((o) => o.id !== id);
    if (this.active?.id === id) {
      this.active = null;
      this.kept = false;
      // It comes back only if the doctor writes more.
      this.quiet = this.key();
    } else if (!this.offers.length && !this.active && this.copied) {
      this.quiet = null;
      this.copied = false;
    }
    this.view();
    this.flush();
  }

  /** Save draft. `replace` removes the offered draft once this one is stored. */
  async save(replace?: string): Promise<boolean> {
    await this.lookup;
    if (!this.patient) return false;
    this.cancel();
    const old = replace ? this.offers.find((o) => o.id === replace) : undefined;
    const ok = await this.write(true, true).stored;
    if (ok && old) {
      await this.deps.store.remove(old.id, old.version);
      this.offers = this.offers.filter((o) => o.id !== old.id);
      this.view();
    }
    return ok;
  }

  /** The prescription was signed: its draft goes, drafts that were not opened stay. */
  signed() {
    const pending = this.timer !== null;
    this.cancel();
    if (this.active) void this.deps.store.remove(this.active.id, this.active.version);
    this.active = null;
    this.kept = false;
    this.quiet = null;
    this.copied = false;
    this.view();
    // Writing added while the save was on its way still needs autosaving.
    if (pending || this.unsaved()) this.touch();
  }

  private remote(changes: DraftChange[]) {
    if (!this.patient || this.checking) return;
    for (const c of changes) {
      if (c.patientId !== this.patient.id) continue;
      if (this.active?.id === c.id) {
        if (c.draft && c.draft.version === this.active.version) continue;
        // Keep what is on the pad. Further writing becomes a separate draft.
        const edited = this.edited;
        this.active = null;
        this.kept = false;
        if (!edited) this.quiet = this.key();
        if (c.draft) {
          this.offers = [c.draft, ...this.offers.filter((o) => o.id !== c.id)];
          this.deps.notify?.("This draft was changed on another device.");
        } else this.deps.notify?.("This draft was finished or deleted on another device.");
        continue;
      }
      const at = this.offers.findIndex((o) => o.id === c.id);
      if (!c.draft) {
        if (at >= 0) this.offers = this.offers.filter((o) => o.id !== c.id);
      } else if (at >= 0) this.offers = this.offers.map((o) => (o.id === c.id ? c.draft! : o));
      else this.offers = [...this.offers, c.draft];
    }
    this.view();
  }
}
