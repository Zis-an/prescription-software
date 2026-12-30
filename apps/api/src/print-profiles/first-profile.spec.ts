import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firstProfile, isOutdated, isUntouched } from "./first-profile";

const at = new Date("2026-12-31T06:00:00Z");
const row = (over = {}) => ({ ...firstProfile({ name: "City Chamber", paperDefault: "a5" }), createdAt: at, updatedAt: at, ...over });

describe("a doctor's first print profile", () => {
  it("is named after the chamber and uses its paper", () => {
    assert.deepEqual(firstProfile({ name: " City Chamber ", paperDefault: "a4" }), {
      name: "City Chamber profile",
      config: { version: 5, auto: true, page: { paper: "A4" } },
    });
    assert.equal(firstProfile({ name: "x" }).config.page.paper, "A5");
    assert.ok(firstProfile({ name: "x".repeat(200) }).name.length <= 80);
  });

  it("is the doctor's own once renamed or saved", () => {
    assert.equal(isUntouched(row()), true);
    assert.equal(isUntouched(row({ updatedAt: new Date(at.getTime() + 1) })), false);
    assert.equal(isUntouched(row({ config: { version: 5, page: { paper: "A5" } } })), false);
  });

  it("is outdated when the chamber changes its name or paper", () => {
    assert.equal(isOutdated(row(), { name: "City Chamber", paperDefault: "a5" }), false);
    assert.equal(isOutdated(row(), { name: "New Name", paperDefault: "a5" }), true);
    assert.equal(isOutdated(row(), { name: "City Chamber", paperDefault: "A4" }), true);
  });
});
