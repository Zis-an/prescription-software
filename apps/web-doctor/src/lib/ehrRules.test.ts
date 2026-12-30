import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { keepNewest, withLocalRx } from "./ehrRules.ts";

const rx = (id: string, day: number, status = "signed") => ({ id, status, authoredOn: `2026-12-${String(day).padStart(2, "0")}T10:00:00Z` });
const ids = (l: { id: string }[]) => l.map((r) => r.id);

describe("local prescriptions", () => {
  it("adds only unsent ones to the server's list, in date order", () => {
    const local = [rx("old", 1), rx("new", 20), rx("mid", 10)];
    const out = withLocalRx([rx("s", 15)], local, (id) => id !== "old");
    assert.deepEqual(ids(out), ["new", "s", "mid"]);
  });

  it("shows the local copy, newest first, when offline", () => {
    assert.deepEqual(ids(withLocalRx(null, [rx("a", 1), rx("b", 5), rx("c", 9, "superseded")], () => false)), ["b", "a"]);
  });

  it("never drops an unsent one to save space", () => {
    assert.deepEqual(ids(keepNewest([rx("a", 1), rx("b", 2), rx("c", 3)], 1, (id) => id === "a")), ["c", "a"]);
  });
});
