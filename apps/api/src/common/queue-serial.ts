import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

type Tx = Prisma.TransactionClient;

/**
 * Allocate next queue serial for chamber+visitDate with retry on unique collision.
 * Concurrent intake can race on max(serial)+1; P2002 → retry.
 */
export async function allocateQueueSerial(
  prisma: PrismaService | Tx,
  chamberId: string,
  visitDate: Date
): Promise<number> {
  const last = await prisma.queueItem.findFirst({
    where: { chamberId, visitDate },
    orderBy: { serial: "desc" },
    select: { serial: true },
  });
  return (last?.serial ?? 0) + 1;
}

export function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "P2002"
  );
}

export async function withSerialRetry<T>(fn: () => Promise<T>, attempts = 6): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isUniqueViolation(err) || i === attempts - 1) throw err;
    }
  }
  throw lastErr;
}
