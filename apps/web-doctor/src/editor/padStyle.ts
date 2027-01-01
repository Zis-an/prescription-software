/**
 * The pad in the look of the print profile: each section's fonts, sizes,
 * colours, spacing and bullets are the ones it prints with. Written as one
 * style sheet, so the sections themselves know nothing about profiles.
 */

import { boxCss, COLOR, join, textCss } from "../print-profiles/css.ts";
import { BANGLA_FONTS, pageSizeMm } from "../print-profiles/defaults.ts";
import { resolveParts } from "../print-profiles/style.ts";
import type { BodySection, BuiltinSection, ListMarker, PartStyle, PrintProfileConfig } from "../print-profiles/types";
import { lenMm } from "../print-profiles/units.ts";
import type { SectionKey } from "./sections/types";

/** The profile section each pad section prints as. Plan, glasses, physiotherapy, diet and vaccination print in the Advice style. */
const PRINTS_AS: Record<SectionKey, BuiltinSection> = {
  cc: "chiefComplaint",
  hx: "history",
  oe: "onExamination",
  inv: "investigations",
  dx: "diagnosis",
  rx: "rx",
  glass: "advice",
  physio: "advice",
  diet: "advice",
  vax: "advice",
  plan: "advice",
  adv: "advice",
  fu: "followUp",
};

/** Print can be smaller than what reads well on a screen. */
const readable = (css: string) => css.replace(/font-size:([^;]+)/g, "font-size:max(12px, $1)");

const MARKER: Record<ListMarker, string> = {
  bullet: '"•"',
  dash: '"–"',
  arrow: '"➤"',
  number: 'counter(rxe-item) "."',
  none: "none",
};

const pen = (p: PartStyle) => (p.highlight && COLOR.test(p.highlight) ? `background-color:${p.highlight}` : "");
const JUSTIFY = { left: "flex-start", center: "center", right: "flex-end" } as const;

function sectionCss(at: string, s: BodySection, cfg: PrintProfileConfig): string {
  const [, pageH] = pageSizeMm(cfg.page);
  const { section, title, list, entity, note, dose } = resolveParts(cfg, s);
  const st = s.style;
  const font = section?.font || cfg.page.fontFamily;
  const text = (p: PartStyle) => readable(join(textCss(p, { inheritFont: font }), boxCss(p), pen(p)));
  const cascade = (p: PartStyle, inheritFont: string) => readable(textCss(p, { cascade: true, inheritFont }));
  const rules: [string, string][] = [];

  if (section) {
    const space = { top: lenMm(st.spaceBefore, pageH), bottom: lenMm(st.spaceAfter, pageH) };
    rules.push([".rxe-paper", join(cascade(section, cfg.page.fontFamily), boxCss(section, space))]);
  }
  if (title) {
    rules.push([".rxe-section-title", boxCss(title)], [".rxe-section-open", `justify-content:${JUSTIFY[title.align]}`]);
    rules.push([".rxe-section-name", readable(join(textCss(title, { inheritFont: font }), pen(title)))]);
  }
  const gap = `gap:${lenMm(st.itemGap, pageH).toFixed(2)}mm`;
  rules.push([".rxe-section-body", join(st.marker === "none" ? "padding-left:0" : "", gap, list ? join(cascade(list, font), boxCss(list)) : "")]);
  rules.push([".rxe-group", gap], [".rxe-bullet::before", `content:${MARKER[st.marker]}`]);
  if (st.marker === "none") rules.push([".rxe-bullet", "display:none"]);
  if (entity) rules.push([".rxe-line-text", text(entity)], [".rxe-line-sub.is-med", text(entity)]);
  if (note) rules.push([".rxe-line-note", text(note)], [".rxe-line-sub.is-note", text(note)]);
  if (dose) rules.push([".rxe-line-sub.is-sig", text(dose)]);

  return rules
    .filter(([, css]) => css)
    .map(([sel, css]) => `${at} ${sel}{${css}}`)
    .join("\n");
}

/** The style sheet of the pad for a print profile. */
export function padCss(cfg: PrintProfileConfig): string {
  const { page, body } = cfg;
  const at = (id: string) => `.rxe-pad [data-section=${JSON.stringify(id)}]`;
  const base = `.rxe-pad{${readable(textCss({ ...PAGE_TEXT, font: page.fontFamily, size: page.fontSize, sizeUnit: page.fontUnit }, { cascade: true }))}}`;
  const core = (Object.keys(PRINTS_AS) as SectionKey[]).flatMap((key) => {
    const s = body.sections.find((x) => x.kind === "builtin" && x.builtin === PRINTS_AS[key]);
    return s ? [sectionCss(at(key), s, cfg)] : [];
  });
  const own = body.sections.filter((s) => s.kind === "list").map((s) => sectionCss(at(`custom:${s.id}`), s, cfg));
  return [base, ...core, ...own].join("\n");
}

const PAGE_TEXT = { fontBn: "", bold: false, italic: false, underline: false, uppercase: false, color: "", highlight: "", align: "left" } as const;

/** Whether the style sheet uses a Bangla font the app itself does not load. */
export const needsBanglaFonts = (css: string) => BANGLA_FONTS.some((f) => f.label !== "Noto Sans Bengali" && css.includes(f.label));
