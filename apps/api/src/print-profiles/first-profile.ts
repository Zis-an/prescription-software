/**
 * The print profile a doctor gets by themselves in each chamber: named after
 * the chamber, on its paper. `auto` stands for the doctor app's standard
 * layout, whose header prints the doctor's and chamber's own details. Saving it
 * in the editor stores a full config without the mark.
 */
export type FirstProfileChamber = { name: string; paperDefault?: string | null };

export function firstProfile(chamber: FirstProfileChamber) {
  const paper = chamber.paperDefault?.toLowerCase() === "a4" ? "A4" : "A5";
  return {
    // As the New profile dialog suggests; a profile name holds 80 characters.
    name: `${chamber.name.trim().slice(0, 72)} profile`,
    config: { version: 5, auto: true, page: { paper } },
  };
}

type Stored = { config: unknown; createdAt: Date; updatedAt: Date };

/** Made by the app and never changed, renamed or chosen by anyone. */
export function isUntouched(p: Stored): boolean {
  return (p.config as { auto?: unknown } | null)?.auto === true && p.createdAt.getTime() === p.updatedAt.getTime();
}

/** The chamber was renamed or got other paper since. */
export function isOutdated(p: Stored & { name: string }, chamber: FirstProfileChamber): boolean {
  const next = firstProfile(chamber);
  return p.name !== next.name || (p.config as { page?: { paper?: unknown } }).page?.paper !== next.config.page.paper;
}
