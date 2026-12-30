import { ONCOLOGY_TREATMENT } from "../editor/sections/treatmentPlan/format";
import { renderSheet, type PrintOnce, type SheetData } from "./render";
import type { BodySection, PaperSize, PrintProfileConfig } from "./types";

/** Changes for one printing: what to leave out, and the paper it goes on. */
export type PrintTweaks = {
  once: PrintOnce;
  /** null: as in the profile. */
  paper: Extract<PaperSize, "A4" | "A5"> | null;
  /** The line between the two columns. null: as in the profile. */
  divider: boolean | null;
};

/** Prints what the profile prints: a pre-printed pad already has its header and footer. */
export function normalTweaks(cfg: PrintProfileConfig): PrintTweaks {
  const bands = cfg.page.mode !== "pad";
  return { once: { header: bands, footer: bands, patient: true, hidden: [], keepSpace: false }, paper: null, divider: null };
}

/** The profile with this printing's paper and column line. The doctor's profile is not touched. */
export function tweakedConfig(cfg: PrintProfileConfig, t: PrintTweaks): PrintProfileConfig {
  if (!t.paper && t.divider === null) return cfg;
  return {
    ...cfg,
    page: t.paper ? { ...cfg.page, paper: t.paper } : cfg.page,
    body: t.divider === null ? cfg.body : { ...cfg.body, divider: t.divider },
  };
}

export type SectionChoice = { id: string; title: string };

const EMPTY_TITLE: Record<BodySection["kind"], string> = { builtin: "Section", text: "Text", space: "Blank space", list: "List" };

function titleOf(id: string, cfg: PrintProfileConfig, data: SheetData): string {
  const s = cfg.body.sections.find((x) => x.id === id);
  if (s) return s.title || (s.kind === "builtin" && s.builtin === "signature" ? "Signature" : EMPTY_TITLE[s.kind]);
  // Printed under the advice section's id: glasses, physiotherapy, diet chart, oncology treatment.
  const extra = id.match(/-extra(\d+)$/);
  return extra ? data.rx.extras?.[Number(extra[1])]?.title ?? "Section" : ONCOLOGY_TREATMENT;
}

/** The sections this prescription prints, by column. Empty ones are not on the paper, so there is nothing to leave out. */
export function printedSections(cfg: PrintProfileConfig, data: SheetData): SectionChoice[][] {
  const page = new DOMParser().parseFromString(renderSheet(cfg, data).html, "text/html");
  return [...page.querySelectorAll(".pp-body > .pp-col")].map((col) =>
    [...col.querySelectorAll("[data-section]")].map((el) => {
      const id = el.getAttribute("data-section")!;
      return { id, title: titleOf(id, cfg, data) };
    }),
  );
}
