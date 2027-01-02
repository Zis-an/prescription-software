import assert from "node:assert/strict";
import { test } from "node:test";
import { adviceLines } from "./model.ts";

test("dictated advice splits at sentence ends but keeps decimals whole", () => {
  assert.deepEqual(adviceLines("Drink 2.5 litres of water. Rest well.\n২.৫ লিটার পানি খাবেন। বিশ্রাম নিন"), ["Drink 2.5 litres of water", "Rest well", "২.৫ লিটার পানি খাবেন", "বিশ্রাম নিন"]);
  assert.deepEqual(adviceLines("Count to 10. Then rest"), ["Count to 10", "Then rest"]);
});
