/**
 * A style of the print profile as inline CSS. The printed sheet (render.ts) and
 * the prescription editor's pad (editor/padStyle.ts) both use it, so they look alike.
 */

import type { BoxStyle, Sides, TextStyle } from "./types";
import { lenCss } from "./units.ts";

export const COLOR = /^#[0-9a-f]{3,8}$/i;
export const cssFont = (f: string) => f.replace(/["<>;{}]/g, (c) => (c === '"' ? "'" : ""));

const GENERIC = /^(sans-serif|serif|monospace|cursive|system-ui)$/;

/** A font list with the Bangla font right after the English one, so Bangla letters use it. */
export function fontStack(latin: string, bn: string): string {
  if (!bn) return latin;
  const fams = latin.split(",").map((x) => x.trim()).filter(Boolean);
  if (!fams.length || GENERIC.test(fams[0])) return [bn, ...fams].join(", ");
  return [fams[0], bn, ...fams.slice(1)].join(", ");
}

export type TextOpts = {
  align?: boolean;
  /** Section and list boxes: only font, size and colour, which everything inside inherits. */
  cascade?: boolean;
  /** The English font in effect here, used when only a Bangla font is chosen. */
  inheritFont?: string;
};

/** Inline CSS for a text style. Unset values inherit from the section, then the page. */
export function textCss(t: TextStyle, opts: TextOpts = {}): string {
  const out: string[] = [];
  if (t.font || t.fontBn) out.push(`font-family:${cssFont(fontStack(t.font || opts.inheritFont || "sans-serif", t.fontBn))}`);
  if (t.size) out.push(`font-size:${t.size}${t.sizeUnit}`);
  if (opts.cascade) {
    if (t.color && COLOR.test(t.color)) out.push(`color:${t.color}`);
    return out.join(";");
  }
  out.push(`font-weight:${t.bold ? 700 : 400}`);
  out.push(`font-style:${t.italic ? "italic" : "normal"}`);
  if (t.underline) out.push("text-decoration:underline");
  if (t.uppercase) out.push("text-transform:uppercase");
  if (t.color && COLOR.test(t.color)) out.push(`color:${t.color}`);
  if (opts.align && t.align !== "left") out.push(`text-align:${t.align}`);
  return out.join(";");
}

const sideLen = (v: number, u: Sides["u"]) => (v === 0 ? "0" : `${Number(v.toFixed(2))}${u === "pct" ? "%" : u}`);
const sidesCss = (x: Sides) => [x.top, x.right, x.bottom, x.left].map((v) => sideLen(v, x.u)).join(" ");
const BORDER_LINES = new Set(["solid", "dashed", "dotted", "double"]);

/** Inline CSS for margin, padding, border, background and rounded corners. Unset = the sheet's own. */
export function boxCss(b: BoxStyle, add: { top?: number; bottom?: number } = {}): string {
  const out: string[] = [];
  if (b.margin) out.push(`margin:${sidesCss(b.margin)}`);
  if (add.bottom) out.push(`margin-bottom:${b.margin ? `calc(${sideLen(b.margin.bottom, b.margin.u)} + ${add.bottom.toFixed(2)}mm)` : `${add.bottom.toFixed(2)}mm`}`);
  if (b.padding) out.push(`padding:${sidesCss(b.padding)}`);
  if (add.top) out.push(`padding-top:${b.padding ? `calc(${sideLen(b.padding.top, b.padding.u)} + ${add.top.toFixed(2)}mm)` : `${add.top.toFixed(2)}mm`}`);
  const br = b.border;
  if (br && BORDER_LINES.has(br.line)) {
    const line = `${br.width}${br.wu} ${br.line} ${COLOR.test(br.color) ? br.color : "currentColor"}`;
    for (const side of ["top", "right", "bottom", "left"] as const) if (br[side]) out.push(`border-${side}:${line}`);
  }
  if (b.background && COLOR.test(b.background)) out.push(`background:${b.background}`);
  if (b.radius && b.radius.v > 0) out.push(`border-radius:${lenCss(b.radius)}`);
  return out.join(";");
}

export const join = (...css: string[]) => css.filter(Boolean).join(";");
