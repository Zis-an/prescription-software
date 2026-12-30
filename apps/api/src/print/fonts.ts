import { join } from "node:path";
import * as fontkit from "fontkit";

/** Files of one font family. A style it lacks uses the nearest one it has. */
type Family = { regular: string; bold?: string; italic?: string; boldItalic?: string };

/** The families a print profile offers, by their CSS name. */
const FAMILIES: Record<string, Family> = {
  "noto sans": { regular: "NotoSans-Regular", bold: "NotoSans-Bold", italic: "NotoSans-Italic", boldItalic: "NotoSans-BoldItalic" },
  "noto serif": { regular: "NotoSerif-Regular", bold: "NotoSerif-Bold", italic: "NotoSerif-Italic", boldItalic: "NotoSerif-BoldItalic" },
  "noto sans bengali": { regular: "NotoSansBengali-Regular", bold: "NotoSansBengali-Bold" },
  "noto serif bengali": { regular: "NotoSerifBengali-Regular", bold: "NotoSerifBengali-Bold" },
  "hind siliguri": { regular: "HindSiliguri-Regular", bold: "HindSiliguri-Bold" },
  "tiro bangla": { regular: "TiroBangla-Regular" },
  "baloo da 2": { regular: "BalooDa2-Regular", bold: "BalooDa2-Bold" },
  // Built into every PDF reader, with the same letter widths as the font named.
  arial: { regular: "Helvetica", bold: "Helvetica-Bold", italic: "Helvetica-Oblique", boldItalic: "Helvetica-BoldOblique" },
  "times new roman": { regular: "Times-Roman", bold: "Times-Bold", italic: "Times-Italic", boldItalic: "Times-BoldItalic" },
  "courier new": { regular: "Courier", bold: "Courier-Bold", italic: "Courier-Oblique", boldItalic: "Courier-BoldOblique" },
  symbols: { regular: "NotoSansSymbols2-Regular" },
  math: { regular: "NotoSansMath-Regular" },
};
const ALIAS: Record<string, string> = { georgia: "noto serif", serif: "noto serif", "sans-serif": "noto sans", monospace: "courier new", helvetica: "arial" };
/** For letters none of the page's own fonts have. */
const LAST = ["noto sans", "noto sans bengali", "math", "symbols"];

const BUILT_IN = /^(Helvetica|Times|Courier)/;
const file = (name: string) => join(process.env.PRINT_FONT_DIR?.trim() || join(process.cwd(), "assets", "fonts"), `${name}.ttf`);

const coverage = new Map<string, fontkit.Font>();
function has(name: string, code: number): boolean {
  if (BUILT_IN.test(name)) return (code >= 0x20 && code < 0x7f) || (code >= 0xa0 && code <= 0xff);
  let font = coverage.get(name);
  if (!font) coverage.set(name, (font = fontkit.openSync(file(name)) as fontkit.Font));
  return font.hasGlyphForCodePoint(code);
}

/** One font's part of a text. `src` is what PDFKit's `font()` takes; `slant` when the italic must be drawn. */
export type Piece = { text: string; name: string; src: string; slant: boolean };

/** Marks, joiners, and spaces stay in the font of the letter before them, as in a browser. */
const FOLLOWS = /[\p{M}\u200c\u200d\s]/u;

/**
 * Splits a text by the first font of the CSS list that has each letter, which
 * is how the browser chose them: "Tab. Napa ১+০+১" is Latin, then Bangla.
 */
export function pieces(text: string, families: string, bold: boolean, italic: boolean): Piece[] {
  const wanted = families.split(",").map((f) => f.trim().replace(/^["']|["']$/g, "").toLowerCase());
  const names = [...wanted.map((f) => ALIAS[f] ?? f).filter((f) => f in FAMILIES), ...LAST].map((f) => {
    const { regular, bold: b, italic: i, boldItalic: bi } = FAMILIES[f];
    const slanted = bold ? bi : i;
    return { name: (italic && slanted) || (bold && b) || regular, slant: italic && !slanted };
  });
  const out: Piece[] = [];
  for (const ch of text) {
    const last = out[out.length - 1];
    const code = ch.codePointAt(0)!;
    if (last && FOLLOWS.test(ch)) {
      // A joiner the font has no glyph for would print as a box.
      if (/\s/.test(ch) || has(last.name, code)) last.text += ch;
      continue;
    }
    const f = names.find((n) => has(n.name, code));
    if (!f) continue;
    if (last?.name === f.name) last.text += ch;
    else out.push({ text: ch, name: f.name, src: BUILT_IN.test(f.name) ? f.name : file(f.name), slant: f.slant });
  }
  return out;
}
