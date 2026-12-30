import PDFDocument from "pdfkit";
import { pieces } from "./fonts";
import type { Item, Page } from "./pages";

/** Draws the pages with PDFKit. Text stays text: it can be searched and copied. */
export function drawPdf(pages: Page[], images: Buffer[], title: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ autoFirstPage: false, margin: 0, info: { Title: title } });
    const parts: Buffer[] = [];
    doc.on("data", (b: Buffer) => parts.push(b));
    doc.on("end", () => resolve(Buffer.concat(parts)));
    doc.on("error", reject);
    try {
      for (const p of pages) {
        doc.addPage({ size: [p.w, p.h], margin: 0 });
        for (const item of p.items) draw(doc, item, images);
      }
      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}

function draw(doc: PDFKit.PDFDocument, i: Item, images: Buffer[]) {
  if (i.o <= 0) return;
  switch (i.k) {
    case "t":
      return drawText(doc, i);
    case "r":
      if (i.w && i.h) (i.r ? doc.roundedRect(i.x, i.y, i.w, i.h, Math.min(i.r, i.w / 2, i.h / 2)) : doc.rect(i.x, i.y, i.w, i.h)).fillColor(i.c, i.o).fill();
      return;
    case "l":
      if (!i.w) return;
      doc.save().lineWidth(i.w).strokeColor(i.c, i.o);
      if (i.d === "dashed") doc.dash(i.w * 3, { space: i.w * 2 });
      if (i.d === "dotted") doc.lineCap("round").dash(0.01, { space: i.w * 2 });
      doc.moveTo(i.x, i.y).lineTo(i.x2, i.y2).stroke().restore();
      return;
    case "p":
      if (i.w && i.h) doc.save().opacity(i.o).image(images[i.n], i.x, i.y, { width: i.w, height: i.h }).restore();
  }
}

function drawText(doc: PDFKit.PDFDocument, t: Extract<Item, { k: "t" }>) {
  const parts = pieces(t.v, t.f, t.b, t.i);
  const wide = parts.map((p) => doc.font(p.src).fontSize(t.s).widthOfString(p.text));
  const total = wide.reduce((a, b) => a + b, 0);
  if (!total) return;
  // The same font as in the browser is as wide as there. Another one (Georgia, a phone's Arial) is made to fit, so words never run into each other.
  const fit = total > t.w * 1.01 && t.w > 0 ? t.w / total : 1;
  let x = t.x;
  doc.fillColor(t.c, t.o);
  parts.forEach((p, n) => {
    doc.font(p.src).fontSize(t.s * fit).text(p.text, x, t.y, { lineBreak: false, baseline: "alphabetic", oblique: p.slant });
    x += wide[n] * fit;
  });
}
