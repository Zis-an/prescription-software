import assert from "node:assert/strict";
import { test } from "node:test";
import { exactFirst, vitalIn } from "./voiceLines.ts";

test("spoken vitals read the right number", () => {
  assert.deepEqual(vitalIn("SpO2 98"), { key: "spo2", value: "98" });
  assert.equal(vitalIn("SpO2 normal"), null);
  assert.equal(vitalIn("Temporal swelling 2 cm"), null);
  assert.deepEqual(vitalIn("Temperature 101"), { key: "temp", value: "101" });
  assert.deepEqual(vitalIn("পালস ৮০"), { key: "pulse", value: "80" });
  assert.deepEqual(vitalIn("BP 120/80"), { key: "bp", value: "120/80" });
});

test("an exact line in a later section wins over a loose one", () => {
  const rows: Record<string, { label: string }[]> = { cc: [{ label: "Fever with chills" }], dx: [{ label: "Fever" }] };
  assert.deepEqual(exactFirst(["cc", "dx"], (k) => rows[k], "fever"), ["dx"]);
  assert.deepEqual(exactFirst(["cc", "dx"], (k) => rows[k], "chills"), ["cc", "dx"]);
});
