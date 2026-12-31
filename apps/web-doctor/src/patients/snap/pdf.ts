/** Photos of a report as one PDF, one photo a page. Made on this computer. Pure, see pdf.test.ts. */

export type JpegPage = { jpeg: Uint8Array; width: number; height: number };

const A4 = [595.28, 841.89] as const;

/** Each photo as large as it fits on an A4 page, turned the way the photo is. */
export function pdfOf(pages: readonly JpegPage[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let at = 0;
  const add = (p: string | Uint8Array) => {
    const bytes = typeof p === "string" ? encoder.encode(p) : p;
    parts.push(bytes);
    at += bytes.length;
  };
  const object = (n: number, ...body: (string | Uint8Array)[]) => {
    offsets[n] = at;
    add(`${n} 0 obj\n`);
    body.forEach(add);
    add("\nendobj\n");
  };

  add("%PDF-1.4\n");
  // Objects: 1 catalogue, 2 page list, then page, drawing and photo for each page.
  const first = (i: number) => 3 + i * 3;
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${first(i)} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  pages.forEach((p, i) => {
    const [w, h] = p.width > p.height ? [A4[1], A4[0]] : A4;
    const k = Math.min(w / p.width, h / p.height);
    const [iw, ih] = [p.width * k, p.height * k];
    const n = first(i);
    const draw = `q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${((w - iw) / 2).toFixed(2)} ${((h - ih) / 2).toFixed(2)} cm /P Do Q`;
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    object(n + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, "\nendstream");
  });
  const table = at;
  const count = 3 + pages.length * 3;
  add(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) add(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);

  const out = new Uint8Array(at);
  let to = 0;
  for (const p of parts) {
    out.set(p, to);
    to += p.length;
  }
  return out;
}
