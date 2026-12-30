import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { RedisService } from "../redis/redis.service";

const EVERY_MS = 6 * 60 * 60_000;
const BATCH = 500;

function daysEnv(name: string, fallback: number) {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw) || raw < 1) return fallback;
  return Math.min(Math.floor(raw), 3650);
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60_000);
}

/**
 * Keeps the activity log from growing without bound.
 * Sync rows are the noisy ones. Account-creation rows stay, because doctor
 * assistant lists still read who created each assistant. Conflict cases keep
 * the sync row they point at.
 */
@Injectable()
export class AuditRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(AuditRetentionService.name);
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  onModuleInit() {
    if (process.env.AUDIT_RETENTION === "0") return;
    void this.run();
    this.timer = setInterval(() => void this.run(), EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run() {
    if (this.busy) return;
    this.busy = true;
    try {
      if (!(await this.redis.claim("audit-retention", EVERY_MS - 10_000))) return;
      const syncDays = daysEnv("AUDIT_SYNC_RETENTION_DAYS", 30);
      const keepDays = daysEnv("AUDIT_RETENTION_DAYS", 365);
      const held = await this.heldAuditIds();
      const syncRemoved = await this.deleteOlderThan(daysAgo(syncDays), held, {
        startsWith: "sync.",
        except: "sync.conflict.resolve",
      });
      const oldRemoved = await this.deleteOlderThan(daysAgo(keepDays), held, {
        except: "user.create",
      });
      const redacted = await this.redactSharePhones(daysAgo(7));
      if (syncRemoved || oldRemoved || redacted) {
        this.log.log(
          `Activity log cleaned: ${syncRemoved} sync rows, ${oldRemoved} older rows, ${redacted} share phone numbers removed`,
        );
      }
    } catch (err) {
      this.log.warn(`Activity log cleanup failed: ${err instanceof Error ? err.message : err}`);
    } finally {
      this.busy = false;
    }
  }

  private async heldAuditIds() {
    const rows = await this.prisma.syncConflictCase.findMany({
      where: { sourceAuditId: { not: null } },
      select: { sourceAuditId: true },
    });
    return [...new Set(rows.map((row) => row.sourceAuditId).filter((id): id is string => !!id))];
  }

  private async deleteOlderThan(
    before: Date,
    held: string[],
    rule: { startsWith?: string; except?: string },
  ) {
    let removed = 0;
    for (;;) {
      const rows = await this.prisma.auditLog.findMany({
        where: {
          createdAt: { lt: before },
          ...(rule.startsWith ? { action: { startsWith: rule.startsWith } } : {}),
          ...(rule.except ? { NOT: { action: rule.except } } : {}),
          ...(held.length ? { id: { notIn: held } } : {}),
        },
        select: { id: true },
        take: BATCH,
      });
      if (!rows.length) return removed;
      const result = await this.prisma.auditLog.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });
      removed += result.count;
      if (rows.length < BATCH) return removed;
    }
  }

  private async redactSharePhones(before: Date) {
    return this.prisma.$executeRaw`
      UPDATE audit_logs
      SET meta = (meta - 'to' - 'shareUrl')
      WHERE action IN ('prescription.share', 'prescription.share.retry')
        AND created_at < ${before}
        AND meta IS NOT NULL
        AND (meta ? 'to' OR meta ? 'shareUrl')
    `;
  }
}
