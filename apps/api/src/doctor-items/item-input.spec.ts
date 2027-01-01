import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanCount, cleanData, cleanKey, cleanKind } from "./item-input";

describe("doctor items", () => {
  it("accepts known kinds only", () => {
    assert.equal(cleanKind("term"), "term");
    assert.equal(cleanKind("note"), "note");
    assert.throws(() => cleanKind("other"), /kind must be one of/);
  });

  it("checks keys per kind", () => {
    assert.equal(cleanKey("term", " hx.medical|dm "), "hx.medical|dm");
    assert.throws(() => cleanKey("term", "fever"), /<section>\|<label>/);
    assert.equal(cleanKey("note", "cc|fever|a91f"), "cc|fever|a91f");
    assert.throws(() => cleanKey("note", "cc|fever"), /<hash>/);
    assert.equal(cleanKey("term", "custom.ব্যায়াম 2|walking"), "custom.ব্যায়াম 2|walking");
    assert.equal(cleanKey("note", "custom.exercise|walking|a1"), "custom.exercise|walking|a1");
    assert.equal(cleanKey("note", "form.eye-exam.angleAfter|angle|a1"), "form.eye-exam.angleAfter|angle|a1");
    assert.throws(() => cleanKey("term", "lst-1|walking"), /<section>/);
    assert.equal(cleanKey("dose", "b:napa 500 mg"), "b:napa 500 mg");
    assert.throws(() => cleanKey("dose", "napa"), /starts with/);
    assert.throws(() => cleanKey("prefs", "layout"), /"editor"/);
    assert.throws(() => cleanKey("med", "  "), /required/);
  });

  it("keeps only each kind's fields", () => {
    assert.deepEqual(cleanData("term", { label: " Fever ", hint: "R50", x: 1 }), { label: "Fever", hint: "R50" });
    assert.deepEqual(cleanData("dose", { dose: "1+0+1", unit: "tablet", route: "iv", supply: "auto", evil: "<b>" }), { dose: "1+0+1", unit: "tablet", route: "iv", supply: "auto" });
    assert.deepEqual(cleanData("note", { label: " At night ", item: "Fever", x: 1 }), { label: "At night", item: "Fever" });
    assert.deepEqual(cleanData("term", { label: "Fever", pos: 3 }), { label: "Fever", pos: 3 });
    assert.deepEqual(cleanData("term", { label: "Fever", hidden: true }), { label: "Fever", hidden: true });
    assert.deepEqual(cleanData("term", { label: "Fever", hidden: "no" }), { label: "Fever" });
    assert.deepEqual(cleanData("note", { label: "At night", pos: 0 }), { label: "At night", pos: 0 });
    assert.throws(() => cleanData("note", { item: "Fever" }), /needs text/);
    assert.throws(() => cleanData("term", { label: "" }), /needs a label/);
    assert.throws(() => cleanData("dose", {}), /needs a dose/);
    assert.throws(() => cleanData("prefs", { big: "x".repeat(30_000) }), /too large/);
  });

  it("keeps recent doses, and lets the default be removed", () => {
    const recent = [{ dose: "1+0+1", unit: "tablet", x: 1 }, { dose: "" }, "bad"];
    assert.deepEqual(cleanData("dose", { dose: "1+1+1", recent }), { dose: "1+1+1", recent: [{ dose: "1+0+1", unit: "tablet" }] });
    assert.deepEqual(cleanData("dose", { dose: "", recent }), { recent: [{ dose: "1+0+1", unit: "tablet" }] });
    assert.deepEqual(cleanData("dose", { dose: "", recent: [] }), { recent: [] });
  });

  it("reads counts safely", () => {
    assert.equal(cleanCount("7"), 7);
    assert.equal(cleanCount(-1), undefined);
    assert.equal(cleanCount("x"), undefined);
  });
});
