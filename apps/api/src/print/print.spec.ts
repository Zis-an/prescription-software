import assert from "node:assert/strict";
import { test } from "node:test";
import { drawPdf } from "./draw";
import { pieces } from "./fonts";
import { type Item, PagesError, pdfName, readImage, readPages } from "./pages";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const text = (v: string, over: Partial<Item> = {}) => ({ k: "t", x: 20, y: 40, w: 200, s: 11, f: '"Noto Sans", "Noto Sans Bengali"', b: false, i: false, c: "#111111", o: 1, v, ...over });

test("each letter uses the first font that has it, and marks stay with their letter", () => {
  const p = pieces("Tab. Napa ১+০+১ ফোঁটা", '"Noto Sans", "Hind Siliguri"', true, false);
  assert.equal(p.map((x) => x.text).join(""), "Tab. Napa ১+০+১ ফোঁটা");
  assert.deepEqual([p[0].name, p[0].text], ["NotoSans-Bold", "Tab. Napa "]);
  assert.equal(p[p.length - 1].name, "HindSiliguri-Bold");
  assert.equal(p[p.length - 1].text, "১ ফোঁটা");
});

test("signs no page font has still print, and Bangla italic is slanted", () => {
  assert.deepEqual(pieces("→➤", "Arial", false, false).map((p) => p.name), ["NotoSansMath-Regular", "NotoSansSymbols2-Regular"]);
  assert.equal(pieces("দিন", '"Noto Sans Bengali"', false, true)[0].slant, true);
});

test("a page becomes a PDF of its size", async () => {
  const pages = readPages(
    [{ w: 419.53, h: 595.28, items: [text("Drop. Olosol ১+১+১ ফোঁটা"), { k: "r", x: 1, y: 1, w: 9, h: 9, r: 2, c: "#ffee00" }, { k: "l", x: 0, y: 5, x2: 90, y2: 5, w: 1, d: "dotted", c: "#333333" }, { k: "p", x: 5, y: 5, w: 20, h: 20, n: 0 }] }, { w: 419.53, h: 595.28, items: [] }],
    1,
  );
  const pdf = await drawPdf(pages, [readImage(PNG)], "Test");
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  const raw = pdf.toString("latin1");
  assert.match(raw, /\/Count 2/);
  assert.match(raw, /MediaBox \[0 0 419\.53 595\.28\]/);
});

test("anything unexpected is refused", () => {
  const page = (item: unknown) => [{ w: 400, h: 500, items: [item] }];
  for (const bad of [text("x", { c: "red" } as never), text("x", { x: NaN }), text("x".repeat(2001)), { k: "p", x: 0, y: 0, w: 1, h: 1, n: 3 }, { k: "z", x: 0, y: 0 }, null]) {
    assert.throws(() => readPages(page(bad), 1), PagesError);
  }
  assert.throws(() => readPages([], 0), PagesError);
  assert.throws(() => readPages([{ w: 1e9, h: 5, items: [] }], 0), PagesError);
});

test("a picture is never a file path", () => {
  for (const bad of ["/etc/passwd", "../../.env", "data:image/svg+xml;base64,AAAA", "data:image/png;base64,AAAA"]) assert.throws(() => readImage(bad), PagesError);
});

test("file names keep Bangla and lose what a header cannot hold", () => {
  assert.equal(pdfName("নুসরাত জাহান 2026-12-29.pdf"), "নুসরাত জাহান 2026-12-29.pdf");
  assert.equal(pdfName('a"\r\nX: y/../b'), "a X y .. b.pdf");
  assert.equal(pdfName(undefined), "prescription.pdf");
});
