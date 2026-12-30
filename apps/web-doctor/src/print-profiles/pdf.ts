import { request } from "../api/client";
import { layoutPages } from "./pages";
import { waitForImages } from "./print";
import { renderSheet, type PrintOnce, type SheetData } from "./render";
import type { PrintProfileConfig } from "./types";

/**
 * Prescription as a PDF file. The print profile is laid out here exactly as
 * for printing, then measured: where every word, line and picture stands. The
 * API draws that with PDFKit (apps/api/src/print), so the server needs no
 * browser of its own and the PDF breaks lines and pages where paper does.
 */
type Item =
  | { k: "t"; x: number; y: number; w: number; s: number; f: string; b: boolean; i: boolean; c: string; o: number; v: string }
  | { k: "r"; x: number; y: number; w: number; h: number; r: number; c: string; o: number }
  | { k: "l"; x: number; y: number; x2: number; y2: number; w: number; d: string; c: string; o: number }
  | { k: "p"; x: number; y: number; w: number; h: number; o: number; n: number };
type Page = { w: number; h: number; items: Item[] };

const PX_PER_MM = 96 / 25.4;
const PT = 72 / 96;
/** The API takes 4 MB. */
const MAX_BYTES = 3_900_000;
const PHOTO_DPI = 300;
/** Bars and modules must keep sharp edges for a scanner. */
const CODE_DPI = 600;

/** Lengths in points, two decimals. */
const pt = (px: number) => Math.round(px * PT * 100) / 100;

/** "rgb(17, 17, 17)" or "rgba(…)" as computed styles give it. null: see-through. */
function readColor(css: string): { c: string; o: number } | null {
  const m = css.match(/[\d.]+/g)?.map(Number);
  if (!m || m.length < 3 || !css.startsWith("rgb")) return null;
  const o = m[3] ?? 1;
  return o > 0 ? { c: `#${m.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`, o } : null;
}

const pen = document.createElement("canvas").getContext("2d")!;
type Metrics = { ascent: number; height: number };
const metricsCache = new Map<string, Metrics>();
const fontOf = (cs: CSSStyleDeclaration) => `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
function metrics(cs: CSSStyleDeclaration): Metrics {
  const font = fontOf(cs);
  let m = metricsCache.get(font);
  if (!m) {
    pen.font = font;
    const t = pen.measureText("x");
    m = { ascent: t.fontBoundingBoxAscent, height: t.fontBoundingBoxAscent + t.fontBoundingBoxDescent };
    metricsCache.set(font, m);
  }
  return m;
}

/** Underlines and strike-throughs reach into the elements inside. */
type Rule = { under: string | null; through: string | null };

/** Pictures are sent once, however many pages they are on. */
class Pictures {
  readonly list: string[] = [];
  private readonly seen = new Map<string, Promise<number>>();

  add(el: HTMLImageElement | SVGSVGElement, w: number, h: number): Promise<number> {
    const key = `${el instanceof HTMLImageElement ? el.src : el.outerHTML}|${w.toFixed(1)}x${h.toFixed(1)}`;
    let n = this.seen.get(key);
    if (!n) {
      this.seen.set(
        key,
        (n = draw(el, w, h).then(
          (url) => this.list.push(url) - 1,
          () => -1,
        )),
      );
    }
    return n;
  }
}

async function draw(el: HTMLImageElement | SVGSVGElement, w: number, h: number): Promise<string> {
  const img = new Image();
  let scale: number;
  let jpeg = false;
  if (el instanceof HTMLImageElement) {
    if (!/^(data|blob):/.test(el.src)) img.crossOrigin = "anonymous";
    img.src = el.src;
    // No finer than the picture itself.
    scale = Math.min(PHOTO_DPI / 96, Math.max(el.naturalWidth / w, el.naturalHeight / h, 0.1));
    jpeg = /^data:image\/jpe?g|\.jpe?g(\?|$)/i.test(el.src);
  } else {
    const svg = el.cloneNode(true) as SVGSVGElement;
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.style.color = getComputedStyle(el).color;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    scale = (el.matches(".pp-qr, .pp-barcode-svg") ? CODE_DPI : PHOTO_DPI) / 96;
  }
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return jpeg ? canvas.toDataURL("image/jpeg", 0.88) : canvas.toDataURL("image/png");
}

class PageReader {
  readonly items: Item[] = [];
  private readonly waits: Promise<unknown>[] = [];
  private readonly box: DOMRect;

  constructor(
    sheet: HTMLElement,
    private readonly pictures: Pictures,
  ) {
    this.box = sheet.getBoundingClientRect();
    this.element(sheet, 1, { under: null, through: null });
  }

  async done(): Promise<Item[]> {
    await Promise.all(this.waits);
    return this.items;
  }

  private x = (v: number) => pt(v - this.box.left);
  private y = (v: number) => pt(v - this.box.top);

  private element(el: Element, opacity: number, rule: Rule) {
    const cs = getComputedStyle(el);
    // Hidden parts keep their space on paper and print nothing.
    if (cs.display === "none" || cs.visibility !== "visible") return;
    const o = Math.round(opacity * Number(cs.opacity) * 1000) / 1000;
    if (el instanceof HTMLImageElement || el instanceof SVGSVGElement) {
      this.picture(el, o);
      return;
    }
    const rects = cs.display === "inline" ? [...el.getClientRects()] : [el.getBoundingClientRect()];
    for (const r of rects) this.background(r, cs, o);
    for (const r of rects) this.borders(r, cs, o);
    if (cs.display === "list-item") this.marker(el as HTMLElement, cs, o);

    const own = cs.textDecorationLine;
    const line = readColor(cs.textDecorationColor)?.c ?? null;
    const inside: Rule = {
      under: own.includes("underline") ? line : cs.display.startsWith("inline-") ? null : rule.under,
      through: own.includes("line-through") ? line : cs.display.startsWith("inline-") ? null : rule.through,
    };
    for (const n of el.childNodes) {
      if (n instanceof Text) this.text(n, cs, o, inside);
      else if (n instanceof Element) this.element(n, o, inside);
    }
  }

  private picture(el: HTMLImageElement | SVGSVGElement, o: number) {
    const r = el.getBoundingClientRect();
    if (r.width < 0.5 || r.height < 0.5 || (el instanceof HTMLImageElement && !el.naturalWidth)) return;
    const item: Item = { k: "p", x: this.x(r.left), y: this.y(r.top), w: pt(r.width), h: pt(r.height), o, n: 0 };
    this.items.push(item);
    this.waits.push(
      this.pictures.add(el, r.width, r.height).then((n) => {
        if (n < 0) {
          const at = this.items.indexOf(item);
          if (at >= 0) this.items.splice(at, 1);
        } else item.n = n;
      }),
    );
  }

  private background(r: DOMRect, cs: CSSStyleDeclaration, o: number) {
    if (!r.width || !r.height) return;
    const bg = readColor(cs.backgroundColor);
    if (bg) this.items.push({ k: "r", x: this.x(r.left), y: this.y(r.top), w: pt(r.width), h: pt(r.height), r: pt(parseFloat(cs.borderTopLeftRadius) || 0), c: bg.c, o: o * bg.o });
    // The only pattern on a sheet: lines to write on, 6 mm apart (render.ts).
    if (cs.backgroundImage.startsWith("repeating-linear-gradient")) {
      const step = 6 * PX_PER_MM;
      for (let y = step; y <= r.height + 0.5; y += step) this.line(r.left, r.top + y - 0.25, r.right, r.top + y - 0.25, 0.5, "solid", "#bbbbbb", o);
    }
  }

  private line(x: number, y: number, x2: number, y2: number, w: number, d: string, c: string, o: number) {
    this.items.push({ k: "l", x: this.x(x), y: this.y(y), x2: this.x(x2), y2: this.y(y2), w: pt(w), d, c, o });
  }

  private borders(r: DOMRect, cs: CSSStyleDeclaration, o: number) {
    if (!r.width && !r.height) return;
    // Table cells share their borders: the line runs on the cell's edge, not inside it.
    const shared = cs.display === "table-cell" && cs.borderCollapse === "collapse";
    for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
      const w = parseFloat(cs[`border${side}Width`]);
      const style = cs[`border${side}Style`];
      const color = readColor(cs[`border${side}Color`]);
      if (!w || style === "none" || style === "hidden" || !color) continue;
      const draw = (inset: number, width: number) => {
        const d = style === "dashed" || style === "dotted" ? style : "solid";
        const at = side === "Top" ? r.top + inset : side === "Bottom" ? r.bottom - inset : side === "Left" ? r.left + inset : r.right - inset;
        if (side === "Top" || side === "Bottom") this.line(r.left, at, r.right, at, width, d, color.c, o * color.o);
        else this.line(at, r.top, at, r.bottom, width, d, color.c, o * color.o);
      };
      if (style === "double" && w >= 2) {
        draw(w / 6, w / 3);
        draw((w * 5) / 6, w / 3);
      } else draw(shared ? 0 : w / 2, w);
    }
  }

  /** Words of one text, each where the browser put it. */
  private text(node: Text, cs: CSSStyleDeclaration, o: number, rule: Rule) {
    const color = readColor(cs.color);
    if (!color || !node.data.trim()) return;
    const range = document.createRange();
    const rects = (from: number, to: number) => {
      range.setStart(node, from);
      range.setEnd(node, to);
      return [...range.getClientRects()].filter((r) => r.width > 0);
    };
    for (const m of node.data.matchAll(/\S+/g)) {
      const all = rects(m.index, m.index + m[0].length);
      if (all.length <= 1) {
        if (all[0]) this.word(m[0], all[0], cs, color, o);
        continue;
      }
      // A word longer than its line goes on in the next one: cut it where the browser did.
      let part = "";
      let box: DOMRect | null = null;
      for (const g of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(m[0])) {
        const r = rects(m.index + g.index, m.index + g.index + g.segment.length)[0];
        if (box && r && Math.abs(r.top - box.top) > 2) {
          this.word(part, box, cs, color, o);
          part = "";
          box = null;
        }
        part += g.segment;
        if (r) box = box ? new DOMRect(box.left, box.top, r.right - box.left, box.height) : r;
      }
      if (box) this.word(part, box, cs, color, o);
    }
    if (rule.under || rule.through) {
      const size = parseFloat(cs.fontSize);
      const { ascent, height } = metrics(cs);
      for (const r of rects(0, node.data.length)) {
        const base = r.top + (ascent / height) * r.height;
        if (rule.under) this.line(r.left, base + size * 0.11, r.right, base + size * 0.11, Math.max(0.5, size * 0.05), "solid", rule.under, o);
        if (rule.through) this.line(r.left, base - size * 0.28, r.right, base - size * 0.28, Math.max(0.5, size * 0.05), "solid", rule.through, o);
      }
    }
  }

  private word(v: string, r: DOMRect, cs: CSSStyleDeclaration, color: { c: string; o: number }, o: number) {
    const { ascent, height } = metrics(cs);
    this.write(v, r.left, r.top + (ascent / height) * r.height, r.width, cs, color, o);
  }

  private write(v: string, x: number, base: number, w: number, cs: CSSStyleDeclaration, color: { c: string; o: number }, o: number) {
    const shown = cs.textTransform === "uppercase" ? v.toUpperCase() : v;
    this.items.push({ k: "t", x: this.x(x), y: this.y(base), w: pt(w), s: pt(parseFloat(cs.fontSize)), f: cs.fontFamily, b: Number(cs.fontWeight) >= 600, i: cs.fontStyle !== "normal", c: color.c, o: o * color.o, v: shown });
  }

  /** The bullet, number or dash before a list item: a browser draws it, but it is not in the page's content. */
  private marker(li: HTMLElement, cs: CSSStyleDeclaration, o: number) {
    const type = cs.listStyleType;
    const color = readColor(cs.color);
    if (type === "none" || !color) return;
    const { ascent } = metrics(cs);
    const left = li.getBoundingClientRect().left;
    const base = firstBaseline(li) ?? li.getBoundingClientRect().top + ascent;
    if (type === "disc" || type === "circle" || type === "square") {
      // As Chrome draws it.
      const size = (ascent * (2 / 3) + 1) / 2;
      this.items.push({ k: "r", x: this.x(left - ascent * (2 / 3) - 8), y: this.y(base - ascent / 2), w: pt(size), h: pt(size), r: type === "square" ? 0 : pt(size / 2), c: color.c, o: o * color.o });
      return;
    }
    const quoted = type.match(/^(["'])(.*)\1$/);
    const text = quoted ? quoted[2] : `${itemNumber(li)}. `;
    pen.font = fontOf(cs);
    const width = pen.measureText(text).width;
    const shown = text.trimEnd();
    this.write(shown, left - width, base, pen.measureText(shown).width, cs, color, o);
  }
}

function itemNumber(li: HTMLElement): number {
  if (li.hasAttribute("value")) return (li as HTMLLIElement).value;
  const list = li.parentElement;
  const start = list instanceof HTMLOListElement ? list.start : 1;
  return start + [...(list?.children ?? [])].filter((x) => x.tagName === "LI").indexOf(li);
}

/** The line the first words of an element stand on. */
function firstBaseline(el: Element): number | null {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = [...range.getClientRects()].find((x) => x.width > 0);
    if (!r) continue;
    const { ascent, height } = metrics(getComputedStyle(n.parentElement!));
    return r.top + (ascent / height) * r.height;
  }
  return null;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The pages of a prescription as the API draws them. */
export async function measurePages(cfg: PrintProfileConfig, data: SheetData, once?: PrintOnce): Promise<{ pages: Page[]; images: string[] }> {
  const { html, css, widthMm, heightMm } = renderSheet(cfg, data, { once });
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", left: "-10000px", top: "0", width: `${widthMm}mm`, pointerEvents: "none" });
  const style = document.createElement("style");
  style.textContent = css;
  const root = document.createElement("div");
  // Sanitised and escaped in renderSheet, as for the preview.
  root.innerHTML = html;
  host.append(style, root);
  // Done when the font stylesheet it imports has come, or cannot come.
  const styled = new Promise((r) => {
    style.onload = r;
    style.onerror = r;
  });
  document.body.append(host);
  try {
    await Promise.race([styled, wait(1500)]);
    void root.offsetHeight;
    await waitForImages(host);
    await Promise.race([document.fonts?.ready, wait(3000)]);
    metricsCache.clear();
    layoutPages(root, heightMm);
    await waitForImages(host);
    const pictures = new Pictures();
    const pages = await Promise.all(
      [...root.querySelectorAll<HTMLElement>(".pp-sheet")].map(async (sheet) => ({
        w: pt(widthMm * PX_PER_MM),
        h: pt(heightMm * PX_PER_MM),
        items: await new PageReader(sheet, pictures).done(),
      })),
    );
    return { pages, images: pictures.list };
  } finally {
    host.remove();
  }
}

/** Has the server make the PDF and saves it in the browser's downloads. */
export async function downloadPdf(cfg: PrintProfileConfig, data: SheetData, fileName: string, once?: PrintOnce): Promise<void> {
  const body = JSON.stringify({ ...(await measurePages(cfg, data, once)), fileName });
  if (new Blob([body]).size > MAX_BYTES) throw new Error("The pictures are too large for a PDF. Use a smaller logo or fewer pictures.");
  const file = await request<Blob>("/print/pdf", { method: "POST", body }, "blob");
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileName.replace(/[\\/:*?"<>|]+/g, " ").trim() || "prescription"}.pdf`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
