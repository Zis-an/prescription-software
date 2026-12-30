/** Outbox rules as data (pure), so they can be tested without a browser. */

export type OutboxOp = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  /** Who made it: only sent while this doctor is signed in. */
  doctorId?: string;
  attempts?: number;
  lastError?: string;
};

/** Ops the signed-in doctor may send. One doctor's work never goes to another's account. */
export function opsFor<T extends { doctorId?: string }>(ops: T[], doctorId: string | undefined): T[] {
  return ops.filter((op) => !op.doctorId || op.doctorId === doctorId);
}

/** Marks ops from before owners were kept as the signed-in doctor's. */
export function claimOps<T extends { doctorId?: string }>(ops: T[], doctorId: string | undefined): T[] {
  return doctorId ? ops.map((op) => (op.doctorId ? op : { ...op, doctorId })) : ops;
}

/**
 * The outbox after a push. `current` is the outbox now, not when the push
 * began: ops added meanwhile, and other doctors' ops, stay as they are.
 */
export function afterPush<T extends OutboxOp>(
  current: T[],
  sentIds: Set<string>,
  acked: Set<string>,
  failed: Map<string, string>,
  maxAttempts: number,
  held: Set<string> = new Set(),
): { remaining: T[]; dead: T[] } {
  const remaining: T[] = [];
  const dead: T[] = [];
  for (const op of current) {
    if (!sentIds.has(op.id)) remaining.push(op);
    // Held by a temporary lock on the server: waits for as long as the lock lasts.
    else if (!acked.has(op.id) && held.has(op.id)) remaining.push({ ...op, lastError: failed.get(op.id) || op.lastError });
    else if (!acked.has(op.id)) {
      const next = { ...op, attempts: (op.attempts || 0) + 1, lastError: failed.get(op.id) || op.lastError };
      (next.attempts >= maxAttempts ? dead : remaining).push(next);
    }
  }
  return { remaining, dead };
}

/** The oldest ops that fit in one push. The server takes 4 MB; a long offline day can hold more. */
export function pushBatch<T extends OutboxOp>(ops: T[], maxOps = 200, maxChars = 1_500_000): T[] {
  const batch: T[] = [];
  let size = 0;
  for (const op of ops) {
    size += JSON.stringify(op.payload).length;
    if (batch.length && (batch.length >= maxOps || size > maxChars)) break;
    batch.push(op);
  }
  return batch;
}

export const isDraftOp = (op: { type: string }) => op.type === "rxDraft.put" || op.type === "rxDraft.delete";

/**
 * Adds draft ops. A waiting op for the same draft is replaced, so a long
 * offline stretch sends each draft once. The new op goes last, behind
 * anything queued before it, such as the prescription it changes.
 */
export function withDraftOps<T extends OutboxOp>(ops: T[], added: T[]): T[] {
  const key = (op: T) => `${op.doctorId ?? ""}|${String(op.payload.id)}`;
  const replaced = new Map(added.map((op) => [key(op), op]));
  const merged = new Map(replaced);
  const rest = ops.filter((op) => {
    const next = isDraftOp(op) ? merged.get(key(op)) : undefined;
    if (!next) return true;
    // Keep what the replaced op built on, in case it reached the server after all.
    const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
    const bases = [...new Set([...list(next.payload.bases), String(op.payload.version), ...list(op.payload.bases)])]
      .filter((b) => b !== next.payload.version)
      .slice(0, 40);
    merged.set(key(op), { ...next, payload: { ...next.payload, bases } });
    return false;
  });
  return [...rest, ...merged.values()];
}
