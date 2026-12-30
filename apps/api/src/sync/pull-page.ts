/**
 * One page of a pull, oldest first. When `limit` rows all share one timestamp
 * the cursor could never move on, so every row with that timestamp comes along.
 */
export async function pullPage<T extends { updatedAt: Date }>(
  limit: number,
  since: Date,
  load: (page: { take?: number; at?: Date }) => Promise<T[]>,
): Promise<{ rows: T[]; tail: number | null }> {
  const rows = await load({ take: limit });
  if (rows.length < limit) return { rows, tail: null };
  const tail = rows[rows.length - 1].updatedAt.getTime();
  if (tail > since.getTime()) return { rows, tail };
  const at = new Date(tail);
  return { rows: await load({ at }), tail: tail + 1 };
}

/**
 * Where the next pull starts. When one list was cut short, only up to the
 * earliest cut, so the other lists skip nothing.
 */
export function pullCursor(pages: { rows: { updatedAt: Date }[]; tail: number | null }[], since: Date) {
  const tails = pages.map((p) => p.tail).filter((t): t is number => t != null);
  if (tails.length) return { cursor: new Date(Math.min(...tails)).toISOString(), hasMore: true };
  let last = since.getTime();
  for (const p of pages) for (const r of p.rows) last = Math.max(last, r.updatedAt.getTime());
  return { cursor: new Date(last).toISOString(), hasMore: false };
}
