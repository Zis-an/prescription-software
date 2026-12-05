import {
  Body,
  Controller,
  Get,
  Module,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { IsArray, IsObject, IsOptional, IsString, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { randomBytes } from "node:crypto";
import { PrescriptionStatus, Role, User } from "@prisma/client";
import { AuthModule } from "../auth/auth.module";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { PrismaService } from "../prisma/prisma.service";

class SyncOpDto {
  @IsString() id!: string;
  @IsString() type!: string;
  @IsObject() payload!: Record<string, unknown>;
  @IsOptional() @IsString() createdAt?: string;
}

class SyncPushDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncOpDto)
  ops!: SyncOpDto[];
}

type ConflictRow = {
  opId: string;
  type: string;
  entityType: string;
  entityId: string;
  reason: string;
  resolution: "server_wins" | "client_applied" | "idempotent_ack";
  serverUpdatedAt?: string;
};

function normalizeQueueStatus(raw: unknown): string {
  const s = String(raw || "waiting").trim().toLowerCase();
  if (s === "in_consult" || s === "in-consult" || s === "consult") return "current";
  if (s === "completed" || s === "finished") return "done";
  if (s === "waiting" || s === "current" || s === "done" || s === "skipped") return s;
  return s || "waiting";
}

@Controller("sync")
class SyncController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("status")
  async status() {
    return {
      service: "clinical-os-sync",
      ready: true,
      serverTime: new Date().toISOString(),
      features: ["push", "pull", "conflicts", "auth_required"],
      policy: {
        patients: "last_write_wins",
        queue: "last_write_wins",
        prescriptions: "signed_immutable_idempotent",
      },
    };
  }

  /** Recent sync conflict notes from audit (admin resolution board). */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @Get("conflicts")
  async conflicts(@Query("take") take?: string) {
    const limit = Math.min(Math.max(Number(take) || 50, 1), 200);
    const rows = await this.prisma.auditLog.findMany({
      where: { action: { startsWith: "sync." } },
      orderBy: { createdAt: "desc" },
      take: limit * 3,
      include: { actor: { select: { id: true, fullName: true, role: true } } },
    });
    const conflicts = rows
      .map((r) => {
        const meta = (r.meta || {}) as Record<string, unknown>;
        const conflict = meta.conflict as Record<string, unknown> | undefined;
        if (!conflict) return null;
        return {
          id: r.id,
          createdAt: r.createdAt,
          action: r.action,
          actor: r.actor,
          ...conflict,
        };
      })
      .filter(Boolean)
      .slice(0, limit);
    return { conflicts, serverTime: new Date().toISOString() };
  }

  /**
   * Accept offline outbox ops (JWT required).
   * Conflict policy: LWW by updatedAt; signed Rx create is idempotent by id.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  @Post("push")
  async push(@Req() req: { user: User }, @Body() body: SyncPushDto) {
    const actorId = req.user.id;
    const ackedIds: string[] = [];
    const errors: { id: string; message: string }[] = [];
    const conflicts: ConflictRow[] = [];

    for (const op of body.ops || []) {
      try {
        const result = await this.applyOp(op, actorId, req.user);
        ackedIds.push(op.id);
        if (result.conflict) conflicts.push(result.conflict);
        await this.prisma.auditLog.create({
          data: {
            actorId,
            action: `sync.${op.type}`,
            entityType: "SyncOp",
            entityId: op.id,
            meta: {
              type: op.type,
              conflict: result.conflict || undefined,
            },
          },
        });
      } catch (err) {
        errors.push({
          id: op.id,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return {
      ackedIds,
      errors,
      conflicts,
      serverTime: new Date().toISOString(),
      policy: {
        patients: "last_write_wins",
        queue: "last_write_wins",
        prescriptions: "signed_immutable_idempotent",
      },
    };
  }

  /**
   * Incremental pull for multi-device / reconnect.
   * `since` = ISO timestamp cursor (inclusive gte). Defaults to last ~7 days if omitted.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  @Get("pull")
  async pull(
    @Req() req: { user: User },
    @Query("since") since?: string,
    @Query("take") take?: string
  ) {
    const limit = Math.min(Math.max(Number(take) || 100, 1), 300);
    const sinceDate = since ? new Date(since) : new Date(Date.now() - 7 * 24 * 3600 * 1000);
    if (Number.isNaN(sinceDate.getTime())) {
      return {
        serverTime: new Date().toISOString(),
        since: null,
        patients: [],
        prescriptions: [],
        queue: [],
        error: "Invalid since cursor",
      };
    }

    const doctorId = req.user.role === Role.DOCTOR ? req.user.id : null;
    const chamberIds =
      req.user.role === Role.DOCTOR || req.user.role === Role.ASSISTANT
        ? (
            await this.prisma.userChamber.findMany({
              where: { userId: req.user.id },
              select: { chamberId: true },
            })
          ).map((c) => c.chamberId)
        : [];

    const patientWhere = {
      updatedAt: { gte: sinceDate },
      ...(doctorId ? { ownerDoctorId: doctorId } : {}),
    };

    const [patients, prescriptions, queue] = await Promise.all([
      this.prisma.patient.findMany({
        where: patientWhere,
        orderBy: { updatedAt: "asc" },
        take: limit,
      }),
      this.prisma.prescription.findMany({
        where: {
          updatedAt: { gte: sinceDate },
          status: { in: [PrescriptionStatus.SIGNED, PrescriptionStatus.SUPERSEDED] },
          ...(doctorId ? { doctorId } : {}),
        },
        orderBy: { updatedAt: "asc" },
        take: limit,
        include: {
          lines: { orderBy: { sortOrder: "asc" } },
          patient: { select: { id: true, name: true, phone: true } },
        },
      }),
      this.prisma.queueItem.findMany({
        where: {
          updatedAt: { gte: sinceDate },
          ...(chamberIds.length ? { chamberId: { in: chamberIds } } : {}),
        },
        orderBy: { updatedAt: "asc" },
        take: limit,
        include: {
          patient: { select: { id: true, name: true, phone: true, ageYears: true, sex: true } },
        },
      }),
    ]);

    const stamps = [
      ...patients.map((p) => p.updatedAt.getTime()),
      ...prescriptions.map((p) => p.updatedAt.getTime()),
      ...queue.map((q) => q.updatedAt.getTime()),
    ];
    const hitLimit =
      patients.length >= limit || prescriptions.length >= limit || queue.length >= limit;
    const cursor =
      stamps.length > 0
        ? new Date(Math.max(...stamps)).toISOString()
        : sinceDate.toISOString();

    return {
      serverTime: new Date().toISOString(),
      since: sinceDate.toISOString(),
      cursor,
      hasMore: hitLimit,
      policy: {
        patients: "last_write_wins",
        queue: "last_write_wins",
        prescriptions: "signed_immutable_idempotent",
      },
      patients,
      prescriptions,
      queue,
    };
  }

  private clientStamp(op: SyncOpDto, payload: Record<string, unknown>): Date {
    const raw = payload.updatedAt || payload.authoredOn || op.createdAt;
    const d = raw ? new Date(String(raw)) : new Date(0);
    return Number.isNaN(d.getTime()) ? new Date(0) : d;
  }

  private async applyOp(
    op: SyncOpDto,
    actorId: string,
    user: User
  ): Promise<{ conflict?: ConflictRow }> {
    const p = op.payload || {};
    switch (op.type) {
      case "patient.upsert": {
        const id = String(p.id || "");
        const ownerDoctorId =
          user.role === Role.DOCTOR ? actorId : p.ownerDoctorId ? String(p.ownerDoctorId) : actorId;
        const data = {
          name: String(p.name || "Unknown"),
          nameBn: p.nameBn ? String(p.nameBn) : undefined,
          phone: p.phone ? String(p.phone) : undefined,
          ageYears: typeof p.ageYears === "number" ? p.ageYears : undefined,
          sex: p.sex ? String(p.sex) : undefined,
          allergies: Array.isArray(p.allergies) ? (p.allergies as string[]) : [],
          conditions: Array.isArray(p.conditions) ? (p.conditions as string[]) : [],
          ownerDoctorId,
        };
        if (id) {
          const existing = await this.prisma.patient.findUnique({ where: { id } });
          if (existing && existing.updatedAt > this.clientStamp(op, p)) {
            return {
              conflict: {
                opId: op.id,
                type: op.type,
                entityType: "Patient",
                entityId: id,
                reason: "Server patient is newer than outbox op — kept server version",
                resolution: "server_wins",
                serverUpdatedAt: existing.updatedAt.toISOString(),
              },
            };
          }
          await this.prisma.patient.upsert({
            where: { id },
            create: { id, ...data },
            update: data,
          });
        } else {
          await this.prisma.patient.create({ data });
        }
        return {};
      }
      case "queue.upsert": {
        const chamberId = String(p.chamberId || "");
        const patientId = String(p.patientId || "");
        if (!chamberId || !patientId) throw new Error("queue.upsert requires chamberId + patientId");
        const visitDate = p.visitDate ? new Date(String(p.visitDate)) : new Date();
        visitDate.setHours(0, 0, 0, 0);
        const status = normalizeQueueStatus(p.status);
        const serial =
          typeof p.serial === "number"
            ? p.serial
            : ((
                await this.prisma.queueItem.findFirst({
                  where: { chamberId, visitDate },
                  orderBy: { serial: "desc" },
                })
              )?.serial ?? 0) + 1;
        const existingId = p.id ? String(p.id) : null;
        if (existingId) {
          const existing = await this.prisma.queueItem.findUnique({ where: { id: existingId } });
          if (existing && existing.updatedAt > this.clientStamp(op, p)) {
            if (!(status === "done" && existing.status !== "done")) {
              return {
                conflict: {
                  opId: op.id,
                  type: op.type,
                  entityType: "QueueItem",
                  entityId: existingId,
                  reason: "Server queue row is newer — kept server version",
                  resolution: "server_wins",
                  serverUpdatedAt: existing.updatedAt.toISOString(),
                },
              };
            }
          }
          await this.prisma.queueItem.upsert({
            where: { id: existingId },
            create: {
              id: existingId,
              chamberId,
              patientId,
              serial,
              status,
              feeBdt: typeof p.feeBdt === "number" ? p.feeBdt : undefined,
              visitDate,
            },
            update: {
              status,
              feeBdt: typeof p.feeBdt === "number" ? p.feeBdt : undefined,
            },
          });
        } else {
          await this.prisma.queueItem.create({
            data: {
              chamberId,
              patientId,
              serial,
              status,
              feeBdt: typeof p.feeBdt === "number" ? p.feeBdt : undefined,
              visitDate,
            },
          });
        }
        return {};
      }
      case "prescription.sign": {
        const patientId = String(p.patientId || "");
        // Always bind signed Rx to the authenticated doctor (ignore spoofed payload doctorId)
        const doctorId = actorId;
        if (!patientId) throw new Error("prescription.sign requires patientId");
        if (user.role === Role.ASSISTANT) {
          throw new Error("Assistants cannot push signed prescriptions");
        }
        const rxId = p.id ? String(p.id) : undefined;
        if (rxId) {
          const existing = await this.prisma.prescription.findUnique({ where: { id: rxId } });
          if (existing) {
            return {
              conflict: {
                opId: op.id,
                type: op.type,
                entityType: "Prescription",
                entityId: rxId,
                reason: "Prescription already on server — idempotent ack",
                resolution: "idempotent_ack",
                serverUpdatedAt: existing.updatedAt.toISOString(),
              },
            };
          }
        }
        const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
        if (!patient) throw new Error(`Unknown patient ${patientId} — sync patient.upsert first`);

        const lines = Array.isArray(p.lines) ? (p.lines as Record<string, unknown>[]) : [];
        if (!lines.length) throw new Error("prescription.sign requires at least one line");

        const shareToken =
          (p.shareToken ? String(p.shareToken) : "") || randomBytes(16).toString("hex");
        const verifyCode =
          (p.verifyCode ? String(p.verifyCode) : "") ||
          randomBytes(4).toString("hex").toUpperCase();

        await this.prisma.prescription.create({
          data: {
            id: rxId,
            patientId,
            doctorId,
            chamberId: p.chamberId ? String(p.chamberId) : undefined,
            chiefComplaint: p.chiefComplaint ? String(p.chiefComplaint) : undefined,
            diagnosis: p.diagnosis ? String(p.diagnosis) : undefined,
            advice: p.advice ? String(p.advice) : undefined,
            adviceBn: p.adviceBn ? String(p.adviceBn) : undefined,
            followUpDate: p.followUpDate ? String(p.followUpDate) : undefined,
            status: PrescriptionStatus.SIGNED,
            signedAt: p.signedAt ? new Date(String(p.signedAt)) : new Date(),
            shareToken,
            verifyCode,
            lines: {
              create: lines.map((line, i) => ({
                // Skip medicine FK on sync path — invalid/missing ids must not fail the whole Rx
                medicineId: undefined,
                brand: String(line.brand || "Medicine"),
                generic: line.generic ? String(line.generic) : undefined,
                strength: line.strength ? String(line.strength) : undefined,
                dose: line.dose ? String(line.dose) : undefined,
                frequency: line.frequency ? String(line.frequency) : undefined,
                duration: line.duration ? String(line.duration) : undefined,
                instructions: line.instructions ? String(line.instructions) : undefined,
                instructionsBn: line.instructionsBn ? String(line.instructionsBn) : undefined,
                sortOrder: i,
              })),
            },
          },
        });
        return {};
      }
      case "ping":
        return {};
      default:
        throw new Error(`Unknown sync op type: ${op.type}`);
    }
  }
}

@Module({
  imports: [AuthModule],
  controllers: [SyncController],
})
export class SyncModule {}
