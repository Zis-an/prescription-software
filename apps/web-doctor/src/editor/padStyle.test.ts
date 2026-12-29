import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customSection, defaultConfig } from "../print-profiles/defaults.ts";
import { needsBanglaFonts, padCss } from "./padStyle.ts";

/** The declarations of one rule: section key, then what is styled in it. */
const rule = (css: string, key: string, part: string) => css.split("\n").find((l) => l.startsWith(`.rxe-pad [data-section="${key}"] ${part}{`)) ?? "";

describe("the pad in the look of the print profile", () => {
  it("takes the page's text size, and titles have no colour of their own (black) until one is set", () => {
    const css = padCss(defaultConfig());
    assert.match(css.split("\n")[0], /font-size:max\(12px, 10pt\)/);
    assert.doesNotMatch(rule(css, "cc", ".rxe-section-name"), /color/);
    assert.match(rule(css, "rx", ".rxe-section-name"), /font-size:max\(12px, 18pt\)/);
  });

  it("follows the title colour and size, for every section or for one", () => {
    const c = defaultConfig();
    c.body.style.title = { color: "#1f4e9b", size: 12 };
    c.body.sections.find((s) => s.id === "b-advice")!.style.parts.title.style = { color: "#aa0000" };
    const css = padCss(c);
    assert.match(rule(css, "cc", ".rxe-section-name"), /font-size:max\(12px, 12pt\).*color:#1f4e9b/);
    // Diet chart and the others without a section of their own print as Advice.
    for (const key of ["adv", "diet"]) assert.match(rule(css, key, ".rxe-section-name"), /color:#aa0000/);
  });

  it("follows item and note styles, padding, spacing and bullets", () => {
    const c = defaultConfig();
    c.body.style.entity = { bold: true };
    c.body.style.note = { italic: true };
    c.body.style.list = { padding: { top: 0, right: 0, bottom: 0, left: 6, u: "mm" } };
    c.body.sections[0].style.marker = "dash";
    const css = padCss(c);
    assert.match(rule(css, "cc", ".rxe-line-text"), /font-weight:700/);
    assert.match(rule(css, "cc", ".rxe-line-note"), /font-style:italic/);
    assert.match(rule(css, "cc", ".rxe-section-body"), /padding:0 0 0 6mm/);
    assert.match(rule(css, "cc", ".rxe-paper"), /margin-bottom:3\.00mm/);
    assert.match(rule(css, "cc", ".rxe-bullet::before"), /"–"/);
    assert.match(rule(css, "rx", ".rxe-bullet::before"), /counter/);
  });

  it("styles the doctor's own list sections, and says when a Bangla font is needed", () => {
    const c = defaultConfig();
    const own = customSection("list", 0);
    c.body.sections.push(own);
    assert.match(rule(padCss(c), `custom:${own.id}`, ".rxe-section-name"), /font-weight:700/);
    assert.equal(needsBanglaFonts(padCss(c)), false);
    c.body.style.entity = { fontBn: '"Hind Siliguri"' };
    assert.equal(needsBanglaFonts(padCss(c)), true);
  });
});
