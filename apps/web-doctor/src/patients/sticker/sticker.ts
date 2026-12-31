import { barcodeSvg } from "../../print-profiles/barcode.ts";

/** Patient stickers: sizes, what they show and the page to print. Pure, see sticker.test.ts. */

export type Size = {
  label: string;
  /** Millimetres of one label. */
  w: number;
  h: number;
  /** A sheet of labels in place of a roll: its paper, how many, and where the first one starts. */
  sheet?: { cols: number; rows: number; left: number; top: number; gapX: number; gapY: number };
};

/** Label rolls first, then ready-cut A4 sheets. */
export const SIZES = {
  "38x25": { label: "38 × 25 mm", w: 38, h: 25 },
  "50x25": { label: "50 × 25 mm", w: 50, h: 25 },
  "50x30": { label: "50 × 30 mm", w: 50, h: 30 },
  "60x40": { label: "60 × 40 mm", w: 60, h: 40 },
  "70x50": { label: "70 × 50 mm", w: 70, h: 50 },
  "100x50": { label: "100 × 50 mm", w: 100, h: 50 },
  a4x24: { label: "A4 sheet, 24 labels (70 × 37 mm)", w: 70, h: 37, sheet: { cols: 3, rows: 8, left: 0, top: 0.5, gapX: 0, gapY: 0 } },
  a4x65: { label: "A4 sheet, 65 labels (38 × 21 mm)", w: 38.1, h: 21.2, sheet: { cols: 5, rows: 13, left: 4.65, top: 10.7, gapX: 2.5, gapY: 0 } },
} satisfies Record<string, Size>;
export type SizeId = keyof typeof SIZES;
export const sizeOf = (id: SizeId): Size => SIZES[id];

export const FIELDS = { facts: "Age and sex", phone: "Mobile number", blood: "Blood group", chamber: "Chamber name", date: "Today's date" } as const;
export type Field = keyof typeof FIELDS;

export type Setup = { size: SizeId; show: Field[] };
/** The mobile number is off at first: a sticker is seen by others. */
export const FIRST: Setup = { size: "50x25", show: ["facts"] };

/** A saved choice, with what is no longer known left out. */
export function readSetup(saved: string | null): Setup {
  try {
    const s = JSON.parse(saved || "null") as Partial<Setup> | null;
    if (!s || typeof s !== "object") return FIRST;
    return {
      size: s.size && Object.hasOwn(SIZES, s.size) ? s.size : FIRST.size,
      show: Array.isArray(s.show) ? s.show.filter((f) => Object.hasOwn(FIELDS, f)) : FIRST.show,
    };
  } catch {
    return FIRST;
  }
}

export const MAX_COPIES = 100;
/** "12" → 12, at least 1 and at most 100. */
export const copiesIn = (text: string): number => Math.min(MAX_COPIES, Math.max(1, Math.round(Number(text)) || 1));

export type Person = { name: string; code: string } & Partial<Record<Field, string>>;

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** One label. A patient registered offline has no ID yet: then it carries no barcode. */
export function labelHtml(p: Person, setup: Setup): string {
  const { w, h } = sizeOf(setup.size);
  const on = (f: Field) => (setup.show.includes(f) ? (p[f] ?? "").trim() : "");
  const line = [on("facts"), on("blood"), on("phone")].filter(Boolean).join(" · ");
  const foot = [on("chamber"), on("date")].filter(Boolean).join(" · ");
  // Text follows the label's size, within what can be read and what fits.
  const pt = Math.min(11, Math.max(6.5, h * 0.27));
  return `<div class="stk" style="width:${w}mm;height:${h}mm;font-size:${pt.toFixed(1)}pt">
<b>${esc(p.name)}</b>${line ? `<span>${esc(line)}</span>` : ""}${p.code ? `<div class="stk-bar">${barcodeSvg(p.code)}</div><span class="stk-code">${esc(p.code)}</span>` : ""}${foot ? `<small>${esc(foot)}</small>` : ""}
</div>`;
}

export const LABEL_CSS = `.stk{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:.3mm;padding:1.2mm 1.6mm;overflow:hidden;background:#fff;color:#000;font-family:"Noto Sans","Noto Sans Bengali","Nirmala UI",Vrinda,sans-serif;line-height:1.2;text-align:center}
.stk>b,.stk>span,.stk>small{flex:none;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.stk>b{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal;line-height:1.1}
.stk>span{font-size:.85em}.stk>small{color:inherit;font-size:.72em}
.stk>.stk-code{letter-spacing:.08em}
.stk-bar{flex:1 1 0;min-height:4mm;max-height:14mm}
.stk-bar svg{display:block;width:100%;height:100%}`;

/** The whole page to print: one label per page of a roll, or placed on A4 sheets from label number `from`. */
export function stickerPage(p: Person, setup: Setup, copies: number, from = 1): string {
  const { w, h, sheet } = sizeOf(setup.size);
  const one = labelHtml(p, setup);
  const n = Math.min(MAX_COPIES, Math.max(1, copies));
  const head = (css: string, body: string) => `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Sticker ${esc(p.code || p.name)}</title><style>*{box-sizing:border-box}html,body{margin:0;background:#fff}${LABEL_CSS}\n${css}</style></head><body>${body}</body></html>`;
  if (!sheet) return head(`@page{size:${w}mm ${h}mm;margin:0}.stk{break-inside:avoid}.stk+.stk{break-before:page}`, one.repeat(n));
  const per = sheet.cols * sheet.rows;
  const start = Math.min(per, Math.max(1, from)) - 1;
  const pages: string[] = [];
  for (let i = 0; i < start + n; i += per) {
    const cells = Array.from({ length: Math.min(per, start + n - i) }, (_, k) => (i + k < start ? "<i></i>" : one));
    pages.push(`<section>${cells.join("")}</section>`);
  }
  return head(
    `@page{size:A4;margin:0}section{display:grid;grid-template-columns:repeat(${sheet.cols},${w}mm);grid-auto-rows:${h}mm;gap:${sheet.gapY}mm ${sheet.gapX}mm;width:210mm;padding:${sheet.top}mm 0 0 ${sheet.left}mm;overflow:hidden}section+section{break-before:page}`,
    pages.join(""),
  );
}
