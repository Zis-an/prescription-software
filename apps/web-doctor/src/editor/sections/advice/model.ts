import type { AdvItem, RxContentV2 } from "../../content";

export type { AdvItem };

export function newAdvice(label: string, labelBn?: string, termId?: string): AdvItem {
  return { label: label.trim(), ...(labelBn ? { labelBn } : {}), ...(termId ? { termId } : {}) };
}

/** Dictated advice, one item per sentence ("।", ".", "?", "!" or a new line). A decimal point ("2.5") stays. */
export function adviceLines(text: string): string[] {
  return text
    .split(/(?:[\n।?!]|(?<![0-9০-৯])\.|\.(?![0-9০-৯]))+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 1);
}

export function countAdvice(c: RxContentV2): number {
  return c.adv.length;
}
