/** Rules for the prescriptions kept on this computer (pure, so they can be tested). */

type Rx = { id: string; status: string; authoredOn: string };

const time = (rx: Rx) => Date.parse(rx.authoredOn) || 0;

export const newestFirst = <T extends Rx>(list: T[]): T[] => [...list].sort((a, b) => time(b) - time(a));

/**
 * The server's list plus what was signed on this computer and has not reached
 * it. `server` is null when the server could not be asked: then the local copy is all there is.
 */
export function withLocalRx<T extends Rx>(server: T[] | null, local: T[], waiting: (id: string) => boolean): T[] {
  const seen = new Set((server ?? []).map((r) => r.id));
  const extra = local.filter((r) => !seen.has(r.id) && r.status !== "superseded" && (!server || waiting(r.id)));
  if (!server) return newestFirst(extra);
  return extra.length ? newestFirst([...extra, ...server]) : server;
}

/** The newest `max`, and every one still waiting to be sent. */
export function keepNewest<T extends Rx>(list: T[], max: number, waiting: (id: string) => boolean): T[] {
  return newestFirst(list).filter((r, i) => i < max || waiting(r.id));
}
