import assert from "node:assert/strict";
import * as path from "node:path";
import { describe, it } from "node:test";
import { readPackDir } from "./preset-seed";

type Pack = { terms: Record<string, { label: string }[]>; groups?: { section: string; name: string; items: { label: string }[] }[] };

const { files } = readPackDir(path.join(__dirname, "../../prisma/presets"));
const isTop = (name: string) => name.startsWith("top/");
const templates = files.filter((f) => isTop(f.name)).flatMap((f) => ((f.data as Pack).groups ?? []).map((g) => ({ ...g, file: f.name })));
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

describe("specialty templates", () => {
  it("keeps 5 to 10 for each section", () => {
    for (const s of ["cc", "oe", "inv", "dx", "plan", "adv"]) {
      const n = templates.filter((g) => g.section === s).length;
      assert.ok(n >= 5 && n <= 10, `${s}: ${n}`);
    }
  });

  it("uses only lines from the DigitalRx term lists", () => {
    const real = new Set<string>();
    for (const f of files.filter((x) => !isTop(x.name))) for (const [s, list] of Object.entries((f.data as Pack).terms ?? {})) for (const t of list) real.add(`${s}|${norm(t.label)}`);
    for (const g of templates) for (const i of g.items) assert.ok(real.has(`${g.section}|${norm(i.label)}`), `${g.file}: ${g.name}: ${i.label}`);
  });

  it("has no repeated names or items", () => {
    const names = templates.map((g) => `${g.file}|${g.section}|${norm(g.name)}`);
    assert.equal(new Set(names).size, names.length);
    for (const g of templates) assert.equal(new Set(g.items.map((i) => norm(i.label))).size, g.items.length, g.name);
  });
});
