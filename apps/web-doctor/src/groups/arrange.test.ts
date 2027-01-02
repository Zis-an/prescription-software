import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DoctorItem } from "../doctorData/itemRules.ts";
import { arrangeTemplates, templateKey } from "./arrange.ts";

describe("arrangeTemplates", () => {
  it("puts placed templates first, leaves hidden ones out and keeps the rest as given", () => {
    const saved = new Map<string, DoctorItem>();
    const save = (id: string, data: Record<string, unknown>) => saved.set(templateKey(id), { kind: "term", key: templateKey(id), data, useCount: 0, lastUsedAt: null, updatedAt: "" });
    save("d", { label: "D", pos: 0 });
    save("b", { label: "B", hidden: true });
    save("c", { label: "C", pos: 1 });
    const list = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
    assert.deepEqual(arrangeTemplates(list, (k) => saved.get(k)).map((t) => t.id), ["d", "c", "a", "e"]);
  });
});
