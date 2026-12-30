import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ContentError } from "../prescriptions/content";
import { cleanDraftWrite, DRAFT_MS, draftExpired, draftTime, MAX_DRAFT_CHARS, planDraftWrite, type StoredDraft } from "./draft-rules";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const content = (label = "Fever") => ({
  schemaVersion: 2, cc: [{ label }], hx: [], oe: { vitals: {}, findings: [] }, inv: [], dx: [], rx: [{ brand: "Napa", dose: "" }], plan: [], adv: [], fu: null, groupsApplied: [],
});
const put = (over: Record<string, unknown> = {}) =>
  cleanDraftWrite("put", { id: "d1", patientId: "p1", version: "v2", bases: ["v1"], forkId: "f1", updatedAt: iso(NOW), content: content(), ...over }, NOW);
const del = (over: Record<string, unknown> = {}) =>
  cleanDraftWrite("delete", { id: "d1", patientId: "p1", version: "v3", bases: ["v1"], updatedAt: iso(NOW), ...over }, NOW);
const row = (over: Partial<StoredDraft> = {}): StoredDraft => ({ id: "d1", version: "v1", history: ["v1"], deleted: false, ...over });

describe("rx draft input", () => {
  it("keeps half-written content as it is", () => {
    const w = put({ kept: true, saved: { id: "rx1", authoredOn: iso(NOW), snapshot: "{}", verifyCode: "AB" } });
    assert.deepEqual(w.body?.content, content());
    assert.equal(w.body?.kept, true);
    assert.equal(w.body?.saved?.id, "rx1");
  });

  it("refuses malformed or oversized drafts", () => {
    assert.throws(() => put({ id: "../x" }), ContentError);
    assert.throws(() => put({ content: { schemaVersion: 2 } }), ContentError);
    assert.throws(() => put({ content: { ...content(), rx: "x" } }), ContentError);
    assert.throws(() => put({ content: content("x".repeat(MAX_DRAFT_CHARS)) }), ContentError);
    assert.throws(() => put({ updatedAt: "soon" }), ContentError);
  });

  it("drops characters the database cannot store", () => {
    assert.deepEqual((put({ content: content("a\u0000b") }).body?.content.cc as unknown[])[0], { label: "ab" });
  });

  it("measures age on the device's own clock and expires after 14 days", () => {
    const slow = NOW - 30 * 86_400_000;
    assert.equal(draftTime(iso(slow - 5000), iso(slow), NOW).getTime(), NOW - 5000);
    assert.equal(draftTime(iso(NOW + 9999), undefined, NOW).getTime(), NOW);
    assert.equal(draftExpired(new Date(NOW - DRAFT_MS + 1), NOW), false);
    assert.equal(draftExpired(new Date(NOW - DRAFT_MS - 1), NOW), true);
  });
});

describe("rx draft conflicts", () => {
  it("creates a new draft and replaces the version it builds on", () => {
    assert.deepEqual(planDraftWrite([], put({ bases: [] })), { kind: "write", id: "d1", history: ["v2"] });
    assert.deepEqual(planDraftWrite([row()], put()), { kind: "write", id: "d1", history: ["v2", "v1"] });
  });

  it("applies a replayed or overtaken write once", () => {
    const r = row({ version: "v3", history: ["v3", "v2", "v1"] });
    assert.equal(planDraftWrite([r], put()).kind, "replay");
  });

  it("keeps both when another device wrote in between", () => {
    const other = row({ version: "x1", history: ["x1", "v1"] });
    assert.deepEqual(planDraftWrite([other], put()), { kind: "write", id: "f1", history: ["v2", "v1"] });
    assert.equal(planDraftWrite([{ ...other, deleted: true }], put()).id, "f1");
  });

  it("sends later edits to the separate draft", () => {
    const rows = [row({ version: "x1", history: ["x1", "v1"] }), row({ id: "f1", version: "v2", history: ["v2", "v1"] })];
    assert.equal(planDraftWrite(rows, put({ version: "v4", bases: ["v2", "v1"] })).id, "f1");
  });

  it("does not delete work the device never saw", () => {
    assert.equal(planDraftWrite([row()], del()).kind, "write");
    assert.equal(planDraftWrite([row({ version: "x1", history: ["x1"] })], del()).kind, "skip");
  });
});
