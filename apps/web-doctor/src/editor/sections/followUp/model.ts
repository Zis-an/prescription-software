import type { FuContent, RxContentV2 } from "../../content";

export type { FuContent };

export function isFollowUpSet(fu: FuContent | null): fu is FuContent {
  return !!fu && !!(fu.date || fu.days || fu.texts.length || fu.tests?.length);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What the last visit asked to have tested by now and is not on this prescription yet. */
export function testsStillWanted(asked: readonly string[] | undefined, inv: readonly { label: string }[]): string[] {
  return (asked ?? []).filter((t) => !inv.some((i) => same(i.label, t)));
}

/** Follow-up is one line on the pad. */
export function countFollowUp(c: RxContentV2): number {
  return isFollowUpSet(c.fu) ? 1 : 0;
}

/** Date `days` after `fromIso`, as yyyy-mm-dd. */
export function addDays(fromIso: string, days: number): string {
  const [y, m, d] = fromIso.split("-").map(Number);
  const t = new Date(y, m - 1, d + days);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
}
