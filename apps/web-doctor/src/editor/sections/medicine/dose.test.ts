import assert from "node:assert/strict";
import { test } from "node:test";
import { typedDurationNumber } from "./dose.ts";

test("a typed duration takes one whole number and refuses decimals and ranges", () => {
  assert.equal(typedDurationNumber("10"), "10");
  assert.equal(typedDurationNumber("১২ দিন"), "12");
  assert.equal(typedDurationNumber("none"), "");
  assert.equal(typedDurationNumber("1.5"), null);
  assert.equal(typedDurationNumber("5-7"), null);
});
