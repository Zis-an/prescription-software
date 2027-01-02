import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DoctorItem } from "../doctorData/itemRules.ts";
import { noteKey } from "../doctorData/notes.ts";
import { arrangeTemplates, templateKey } from "../groups/arrange.ts";
import { itemSections, removedText, searchRows, templateList } from "./itemList.ts";

const item = (kind: DoctorItem["kind"], key: string, data: Record<string, unknown>, over: Partial<DoctorItem> = {}): DoctorItem => ({
  kind, key, data, useCount: 1, lastUsedAt: "2026-12-20T10:00:00Z", updatedAt: "2026-12-20T10:00:00Z", ...over,
});
const term = (section: string, label: string) => item("term", `${section}|${label.toLowerCase()}`, { label });
const note = (section: string, of: string, label: string) => item("note", noteKey(section, of, label), { label, item: of });

const build = (over: Partial<Parameters<typeof itemSections>[0]> = {}) => {
  const sections = itemSections({ terms: [], notes: [], doses: [], ...over });
  const lists = (key: string) => sections.find((s) => s.key === key)!.lists;
  return Object.assign((key: string) => lists(key).flatMap((l) => l.rows), { lists });
};

describe("itemSections", () => {
  it("keeps the suggestion order and joins sub-sections", () => {
    const rows = build({ terms: [term("cc", "Pain"), term("hx.medical", "DM"), term("cc", "Fever"), term("plan.physio", "SWD")] });
    assert.deepEqual(rows("cc").map((r) => r.label), ["Pain", "Fever"]);
    assert.equal(rows.lists("hx")[0].label, "Medical");
    assert.equal(rows.lists("plan")[0].label, "Physiotherapy");
    assert.deepEqual(rows("dx"), []);
  });

  it("puts notes under their item, and removes them with it", () => {
    const [pain] = build({ terms: [term("cc", "Pain")], notes: [note("cc", "Pain", "severe"), note("cc", "pain", "at night")] })("cc");
    assert.deepEqual(pain.notes.map((n) => n.label), ["severe", "at night"]);
    assert.equal(pain.items.length, 3);
    assert.equal(removedText(pain), "“Pain” and 2 notes removed.");
  });

  it("shows notes whose item is not remembered, and does not mix history types", () => {
    const rows = build({ terms: [term("hx.family", "DM")], notes: [note("hx.medical", "DM", "since 2010")] })("hx");
    assert.equal(rows.length, 2);
    assert.equal(rows[0].notes.length, 0);
    assert.equal(rows[1].uses, undefined);
    assert.equal(removedText(rows[1]), "1 note for “DM” removed.");
  });

  it("lists custom sections and specialty fields, each saying where it is from", () => {
    const rows = build({
      terms: [term("custom.exercise plan", "Walking")],
      notes: [note("custom.exercise plan", "Walking", "30 min"), note("form.cardiac-exam.murmur", "Murmur", "pansystolic")],
    });
    assert.deepEqual(rows.lists("custom").map((l) => [l.label, l.rows[0].label, l.rows[0].notes.length]), [["Exercise plan", "Walking", 1]]);
    const [form] = rows.lists("form");
    assert.equal(form.rows[0].label, "Murmur");
    assert.ok(form.label);
    assert.equal(form.movable, false);
  });

  it("finds the item of a note when the name is very long", () => {
    const long = "x".repeat(150);
    assert.equal(build({ terms: [term("adv", long)], notes: [note("adv", long, "daily")] })("adv").length, 1);
  });

  it("adds the presets after the doctor's own, without repeats, and keeps hidden ones apart", () => {
    const presets = new Map([["cc", [{ label: "Fever" }, { label: "Cough" }, { label: "Vertigo" }, { label: "Nausea" }]]]);
    const hidden = item("term", "cc|cough", { label: "Cough", hidden: true });
    const rows = build({ presets, terms: [term("cc", "Gas pain"), term("cc", "fever"), hidden], notes: [note("cc", "Nausea", "after food")] });
    assert.deepEqual(rows("cc").map((r) => [r.label, !!r.preset, r.uses]), [["Gas pain", false, 1], ["fever", true, 1], ["Vertigo", true, undefined], ["Nausea", true, undefined]]);
    assert.equal(rows("cc")[3].notes.length, 1);
    assert.deepEqual(rows("cc")[2].self?.data, { label: "Vertigo" });
    assert.deepEqual(rows.lists("cc")[0].hidden.map((r) => r.label), ["Cough"]);
  });

  it("lists templates in the doctor's order, never as terms", () => {
    const all = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), owner: "preset" as const, fills: "Advice" }));
    const saved = new Map([item("term", templateKey("c"), { label: "C", pos: 0 }), item("term", templateKey("a"), { label: "A", hidden: true })].map((it) => [it.key, it]));
    const get = (k: string) => saved.get(k);
    const list = templateList(all, arrangeTemplates(all, get), get);
    assert.deepEqual([list.rows, list.hidden].map((l) => l.map((r) => r.label)), [["C", "B"], ["A"]]);
    assert.ok(!itemSections({ terms: [...saved.values()], notes: [], doses: [] }).some((s) => s.key === "tpl"));
  });

  it("writes doses in words", () => {
    const rows = build({
      doses: [
        item("dose", "b:napa 500 mg", { dose: "1+0+1", timing: "after_food,prn", duration: "10d" }),
        item("dose", "g:paracetamol 500 mg tab", { dose: "", recent: [{ dose: "1+1+1" }] }, { updatedAt: "2026-12-21T10:00:00Z" }),
      ],
    })("dose");
    assert.deepEqual(rows.map((r) => [r.label, r.sub]), [
      ["Paracetamol 500 mg tab", "No default. Recent: 1+1+1 (any brand)"],
      ["Napa 500 mg", "1+0+1 · After food, As needed · 10 days"],
    ]);
  });
});

describe("searchRows", () => {
  const rows = build({ terms: [term("cc", "Pain"), term("cc", "Fever")], notes: [note("cc", "Pain", "severe"), note("cc", "Pain", "at night")] })("cc");
  it("matches items with all their notes, or only the notes found", () => {
    assert.equal(searchRows(rows, "PAIN")[0].notes.length, 2);
    assert.deepEqual(searchRows(rows, "night").map((r) => r.notes.map((n) => n.label)), [["at night"]]);
    assert.equal(searchRows(rows, "xyz").length, 0);
    assert.equal(searchRows(rows, " ").length, 2);
  });
});
