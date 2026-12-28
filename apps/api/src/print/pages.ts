/**
 * What a PDF is drawn from. The doctor's panel lays the print profile out in
 * the browser, as it does to print, and sends where everything stands
 * (apps/web-doctor/src/print-profiles/pdf.ts). All lengths are in points.
 */
export type Item =
  /** `y` is the line the letters stand on, `w` how wide the browser drew them. */
  | { k: "t"; x: number; y: number; w: number; s: number; f: string; b: boolean; i: boolean; c: string; o: number; v: string }
  | { k: "r"; x: number; y: number; w: number; h: number; r: number; c: string; o: number }
  | { k: "l"; x: number; y: number; x2: number; y2: number; w: number; d: "solid" | "dashed" | "dotted"; c: string; o: number }
  | { k: "p"; x: number; y: number; w: number; h: number; o: number; n: number };

export type Page = { w: number; h: number; items: Item[] };

const MAX_PAGES = 30;
const MAX_ITEMS = 30_000;
/** Longest side of a page: A3 with room to spare. */
const MAX_SIDE = 2000;

export class PagesError extends Error {}

const obj = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new PagesError("The page could not be read");
  return v as Record<string, unknown>;
};
const num = (v: unknown, min = -MAX_SIDE, max = 2 * MAX_SIDE): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new PagesError("A length on the page is out of range");
  return v;
};
const str = (v: unknown, max: number): string => {
  if (typeof v !== "string" || v.length > max) throw new PagesError("A text on the page is too long");
  return v;
};
const color = (v: unknown): string => {
  if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) throw new PagesError("A colour on the page could not be read");
  return v;
};
const LINES = ["solid", "dashed", "dotted"] as const;

function readItem(v: unknown, images: number): Item {
  const i = obj(v);
  const at = { x: num(i.x), y: num(i.y), o: num(i.o ?? 1, 0, 1) };
  switch (i.k) {
    case "t":
      return { k: "t", ...at, w: num(i.w, 0), s: num(i.s, 0.5, 500), f: str(i.f, 400), b: i.b === true, i: i.i === true, c: color(i.c), v: str(i.v, 2000) };
    case "r":
      return { k: "r", ...at, w: num(i.w, 0), h: num(i.h, 0), r: num(i.r ?? 0, 0), c: color(i.c) };
    case "l":
      return { k: "l", ...at, x2: num(i.x2), y2: num(i.y2), w: num(i.w, 0, 100), d: LINES.find((d) => d === i.d) ?? "solid", c: color(i.c) };
    case "p": {
      const n = num(i.n, 0, images - 1);
      if (!Number.isInteger(n)) throw new PagesError("A picture is missing");
      return { k: "p", ...at, w: num(i.w, 0), h: num(i.h, 0), n };
    }
    default:
      throw new PagesError("The page could not be read");
  }
}

/** Checks pages sent by a panel; throws PagesError on anything unexpected. */
export function readPages(raw: unknown, images: number): Page[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_PAGES) throw new PagesError(`A PDF has 1 to ${MAX_PAGES} pages`);
  let left = MAX_ITEMS;
  return raw.map((v) => {
    const p = obj(v);
    if (!Array.isArray(p.items) || (left -= p.items.length) < 0) throw new PagesError("There is too much on the pages");
    return { w: num(p.w, 50, MAX_SIDE), h: num(p.h, 50, MAX_SIDE), items: p.items.map((i) => readItem(i, images)) };
  });
}

/** A picture sent as a data URL. Only PNG and JPEG: PDFKit draws no other kind, and a plain string would be a file path to it. */
export function readImage(url: string): Buffer {
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(url);
  const data = m ? Buffer.from(m[2], "base64") : null;
  const ok = data && (m![1] === "png" ? data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" : data.subarray(0, 3).toString("hex") === "ffd8ff");
  if (!ok) throw new PagesError("A picture could not be read");
  return data;
}

/** A file name safe in a header: letters of any script, digits, spaces, dots, dashes. */
export function pdfName(name: string | undefined): string {
  const base = (name ?? "").replace(/\.pdf$/i, "").replace(/[^\p{L}\p{M}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${base || "prescription"}.pdf`;
}
