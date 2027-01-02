import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formTexts, learnedAt, LEARNED_FIELDS } from "./learned.ts";
import { SPECIALTY_FORMS } from "./index.ts";

const field = (formId: string, id: string) => SPECIALTY_FORMS.find((f) => f.id === formId)!.blocks.flatMap((b) => b.fields).find((f) => f.id === id)!;

describe("remembered specialty fields", () => {
  it("lists only text and dropdown fields that exist and do not belong to one visit", () => {
    for (const [formId, ids] of Object.entries(LEARNED_FIELDS)) {
      const form = SPECIALTY_FORMS.find((f) => f.id === formId);
      assert.ok(form, formId);
      const fields = form.blocks.flatMap((b) => b.fields);
      for (const id of ids) {
        const found = fields.filter((f) => learnedAt(formId, f)?.section === `form.${formId}.${id}`);
        assert.ok(found.length, `${formId}.${id}`);
        for (const f of found) assert.ok((f.kind === "text" || f.kind === "pick") && !f.visit, `${formId}.${f.id}`);
      }
    }
  });

  it("keeps right and left together, and leaves facts about one patient out", () => {
    assert.equal(learnedAt("eye-exam", field("eye-exam", "lidR"))?.section, "form.eye-exam.lid");
    assert.deepEqual(learnedAt("eye-exam", field("eye-exam", "lidL")), learnedAt("eye-exam", field("eye-exam", "lidR")));
    assert.equal(learnedAt("gyne-history", field("gyne-history", "marriedFor")), undefined);
  });

  it("takes typed text, not a dropdown's own choices", () => {
    const specialty = { "cardiac-exam": { murmur: " pansystolic ", apex: "" }, "vascular-exam": { skinR: "normal", skinL: "Shiny" }, "gyne-history": { marriedFor: "3 years" } };
    assert.deepEqual(formTexts({ specialty }, SPECIALTY_FORMS).map((t) => [t.section, t.text, t.whole]), [
      ["form.cardiac-exam.murmur", "pansystolic", false],
      ["form.vascular-exam.skin", "Shiny", true],
    ]);
  });
});
