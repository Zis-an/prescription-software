/**
 * Prescription drafts across a doctor's devices.
 *
 * Writes come through the sync outbox (`POST /sync/push`, ops `rxDraft.put`
 * and `rxDraft.delete`), so drafts written offline arrive later. Changes come
 * back with `GET /sync/pull?draftsSince=<rev>` or `GET /doctors/me/drafts`.
 * Only the doctor who wrote a draft can read or change it.
 */

import { BadRequestException, Body, Controller, Get, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit, Post, Query, Req, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { Prisma, Role, type User } from "@prisma/client";
import { ArrayMaxSize, IsArray, IsIn, IsObject, IsString, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { loadEffectiveOrgControls } from "../org/org.module";
import { patientWhereFor } from "../patients/patient-access";
import { ContentError } from "../prescriptions/content";
import { PrismaService } from "../prisma/prisma.service";
import { cleanDraftWrite, DRAFT_MS, draftExpired, MAX_DRAFTS_PER_DOCTOR, planDraftWrite } from "./draft-rules";

const PAGE = 50;

/** `id` is where the write landed: another id when it became a separate draft. */
export type DraftResult = { id: string; version: string; applied: boolean };

@Injectable()
export class RxDraftsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("RxDrafts");
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    const sweep = () => void this.sweep().catch((e) => this.log.warn(`Draft cleanup failed: ${e instanceof Error ? e.message : e}`));
    sweep();
    this.timer = setInterval(sweep, 3_600_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Devices drop old drafts by themselves, so expired rows need no tombstone. */
  async sweep() {
    await this.prisma.rxDraft.deleteMany({ where: { savedAt: { lt: new Date(Date.now() - DRAFT_MS) } } });
  }

  async apply(user: User, type: "put" | "delete", payload: Record<string, unknown>): Promise<DraftResult> {
    const w = cleanDraftWrite(type, payload);
    const doctorId = user.id;
    const ignored: DraftResult = { id: w.id, version: w.version, applied: false };
    if (draftExpired(w.savedAt)) return ignored;

    const patient = await this.prisma.patient.findFirst({ where: { AND: [{ id: w.patientId }, patientWhereFor(user, w.savedAt)] }, select: { id: true } });
    // Deleted or no longer this doctor's patient: retrying cannot help.
    if (!patient) return ignored;

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rx-drafts:${doctorId}`}, 0))`;
      const rows = await tx.rxDraft.findMany({
        where: { doctorId, OR: [{ patientId: w.patientId }, { id: w.id }] },
        select: { id: true, patientId: true, version: true, history: true, deletedAt: true },
      });
      if (rows.some((r) => r.patientId !== w.patientId)) throw new ContentError("This draft belongs to another patient");
      const plan = planDraftWrite(rows.map((r) => ({ ...r, deleted: !!r.deletedAt })), w);
      if (plan.kind === "replay") return { id: plan.id, version: w.version, applied: true };
      if (plan.kind === "skip") return ignored;

      const existing = rows.find((r) => r.id === plan.id);
      if (w.body && (!existing || existing.deletedAt)) {
        const live = await tx.rxDraft.count({ where: { doctorId, deletedAt: null } });
        if (live >= MAX_DRAFTS_PER_DOCTOR) throw new ContentError(`At most ${MAX_DRAFTS_PER_DOCTOR} drafts per doctor`);
      }
      const data = {
        version: w.version,
        history: plan.history,
        savedAt: w.savedAt,
        content: w.body ? (w.body.content as Prisma.InputJsonObject) : Prisma.DbNull,
        saved: w.body?.saved ? (w.body.saved as Prisma.InputJsonObject) : Prisma.DbNull,
        kept: w.body?.kept ?? false,
        deletedAt: w.body ? null : new Date(),
      };
      await tx.rxDraft.upsert({
        where: { doctorId_id: { doctorId, id: plan.id } },
        create: { doctorId, id: plan.id, patientId: w.patientId, ...data },
        update: data,
      });
      return { id: plan.id, version: w.version, applied: true };
    });
  }

  /** Drafts changed after `since`, deleted ones as tombstones. A first pull (0) leaves tombstones out. */
  async changes(user: User, since: number) {
    if (!Number.isFinite(since) || since < 0) throw new BadRequestException("since must be a revision number (0 or more)");
    const after = Math.floor(since);
    const rows = await this.prisma.rxDraft.findMany({
      where: {
        doctorId: user.id,
        rev: { gt: BigInt(after) },
        savedAt: { gte: new Date(Date.now() - DRAFT_MS) },
        patient: patientWhereFor(user),
        ...(after === 0 ? { deletedAt: null } : {}),
      },
      orderBy: { rev: "asc" },
      take: PAGE + 1,
      include: { patient: true },
    });
    const page = rows.slice(0, PAGE);
    return {
      rev: page.length ? Number(page[page.length - 1].rev) : after,
      hasMore: rows.length > PAGE,
      serverTime: new Date().toISOString(),
      drafts: page.map((d) => ({
        id: d.id,
        patientId: d.patientId,
        version: d.version,
        savedAt: d.savedAt.toISOString(),
        ...(d.deletedAt
          ? { deleted: true }
          : { content: d.content, kept: d.kept, patient: d.patient, ...(d.saved ? { saved: d.saved } : {}) }),
      })),
    };
  }
}

class DraftOpDto {
  @IsString() id!: string;
  @IsIn(["rxDraft.put", "rxDraft.delete"]) type!: "rxDraft.put" | "rxDraft.delete";
  @IsObject() payload!: Record<string, unknown>;
}

class DraftPushDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => DraftOpDto)
  ops!: DraftOpDto[];
}

@Controller("doctors/me/drafts")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR)
class RxDraftsController {
  constructor(
    private readonly drafts: RxDraftsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  changes(@Req() req: { user: User }, @Query("since") since?: string) {
    return this.drafts.changes(req.user, Number(since ?? 0));
  }

  /** The same writes as `/sync/push`, for a doctor who may prescribe while sync push is off. */
  @Post()
  async push(@Req() req: { user: User }, @Body() body: DraftPushDto) {
    const controls = await loadEffectiveOrgControls(this.prisma, req.user);
    if (!controls.syncPushEnabled && !controls.prescriptionSignEnabled) {
      throw new ServiceUnavailableException("Draft sync is locked by Super Admin or your clinic plan");
    }
    const ackedIds: string[] = [];
    const errors: { id: string; message: string }[] = [];
    const drafts: (DraftResult & { opId: string })[] = [];
    for (const op of body.ops) {
      try {
        const r = await this.drafts.apply(req.user, op.type === "rxDraft.put" ? "put" : "delete", op.payload);
        ackedIds.push(op.id);
        drafts.push({ opId: op.id, ...r });
      } catch (err) {
        if (!(err instanceof ContentError)) throw err;
        errors.push({ id: op.id, message: err.message });
      }
    }
    return { ackedIds, errors, drafts, serverTime: new Date().toISOString() };
  }
}

@Module({
  controllers: [RxDraftsController],
  providers: [RxDraftsService],
  exports: [RxDraftsService],
})
export class RxDraftsModule {}
