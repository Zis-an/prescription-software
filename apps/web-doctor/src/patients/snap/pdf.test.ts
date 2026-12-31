import assert from "node:assert/strict";
import { test } from "node:test";
import { pdfOf } from "./pdf.ts";

const latin = (b: Uint8Array) => Buffer.from(b).toString("latin1");

test("one page a photo, turned the way the photo is", () => {
  const pdf = latin(pdfOf([{ jpeg: new Uint8Array([255, 216, 255, 1]), width: 1000, height: 2000 }, { jpeg: new Uint8Array([255, 216, 255, 2, 3]), width: 2000, height: 1000 }]));
  assert.ok(pdf.startsWith("%PDF-") && pdf.endsWith("%%EOF\n") && pdf.includes("/Count 2"));
  assert.ok(pdf.includes("/MediaBox [0 0 595.28 841.89]") && pdf.includes("/MediaBox [0 0 841.89 595.28]"));
  assert.ok(pdf.includes("/Length 4 >>\nstream\n\xff\xd8\xff\x01\nendstream"));
});

test("the table of contents points at every object", () => {
  const pdf = latin(pdfOf([{ jpeg: new Uint8Array(300).fill(200), width: 10, height: 10 }]));
  const table = Number(/startxref\n(\d+)/.exec(pdf)![1]);
  assert.ok(pdf.slice(table).startsWith("xref\n0 6\n"));
  const at = [...pdf.slice(table).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
  assert.equal(at.length, 5);
  at.forEach((o, i) => assert.ok(pdf.slice(o).startsWith(`${i + 1} 0 obj\n`)));
});
