import assert from "node:assert/strict";
import { test } from "node:test";
import { copiesIn, FIRST, labelHtml, readSetup, SIZES, stickerPage, type Size } from "./sticker.ts";

const p = { name: "Rahima <Begum>", code: "P000123", facts: "35 y, female", phone: "01711000000", date: "31/12/2026" };
const count = (html: string, what: RegExp) => (html.match(what) ?? []).length;

test("a label shows the name, the barcode and only what was chosen", () => {
  const html = labelHtml(p, { size: "50x25", show: ["facts"] });
  assert.ok(html.includes("Rahima &lt;Begum&gt;") && html.includes("35 y, female") && html.includes("<svg") && html.includes("P000123"));
  assert.ok(!html.includes("01711000000") && !html.includes("31/12/2026"));
  assert.ok(labelHtml(p, { size: "50x25", show: ["phone", "date"] }).includes("01711000000"));
});

test("without a patient ID there is no barcode", () => {
  assert.ok(!labelHtml({ ...p, code: "" }, FIRST).includes("<svg"));
});

test("a roll prints one label a page", () => {
  const html = stickerPage(p, { size: "38x25", show: [] }, 3);
  assert.equal(count(html, /class="stk"/g), 3);
  assert.ok(html.includes("size:38mm 25mm"));
});

test("a sheet starts at the chosen label and goes on to the next page", () => {
  const html = stickerPage(p, { size: "a4x24", show: [] }, 10, 20);
  assert.equal(count(html, /class="stk"/g), 10);
  assert.equal(count(html, /<i><\/i>/g), 19);
  assert.equal(count(html, /<section>/g), 2);
});

test("every sheet fits on A4", () => {
  for (const s of Object.values(SIZES) as Size[]) {
    if (!s.sheet) continue;
    const { cols, rows, left, top, gapX, gapY } = s.sheet;
    assert.ok(left * 2 + cols * s.w + (cols - 1) * gapX <= 210.01, s.label);
    assert.ok(top * 2 + rows * s.h + (rows - 1) * gapY <= 297.01, s.label);
  }
});

test("a broken saved choice starts afresh, and copies stay sane", () => {
  assert.deepEqual(readSetup("{"), FIRST);
  assert.deepEqual(readSetup('{"size":"9x9","show":["phone","x"]}'), { size: FIRST.size, show: ["phone"] });
  assert.deepEqual(["", "3", "0", "-2", "999", "abc"].map(copiesIn), [1, 3, 1, 1, 100, 1]);
});
