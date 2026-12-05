import {
  Body,
  Controller,
  Get,
  Headers,
  Module,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { IsArray, IsObject, IsOptional, IsString, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { JwtService } from "@nestjs/jwt";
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

@Controller("sync")
class SyncController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService
  ) {}

  @Get("status")
  async status() {
    return {
      service: "clinical-os-sync",
      ready: true,
      serverTime: new Date().toISOString(),
      features: ["push", "pull", "conflicts"],
    };
  }

  /**
   * Accept offline outbox ops. Prefer Bearer token.
   * Conflict policy: LWW by updatedAt; signed Rx create is idempotent by id.
   */
  @Post("push")
  async push(
    @Body() body: SyncPushDto,
    @Headers("authorization") authHeader?: string
  ) {
    let actorId: string | null = null;
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const payload = await this.jwt.verifyAsync<{ sub: string }>(authHeader.slice(7));
        actorId = payload.sub;
      } catch {
        throw new UnauthorizedException("Invalid sync token");
      }
    }

    const ackedIds: string[] = [];
    const errors: { id: string; message: string }[] = [];
    const conflicts: ConflictRow[] = [];

    for (const op of body.ops || []) {
      try {
        const result = await this.applyOp(op, actorId);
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
    };
  }

  /**
   * Incremental pull for multi-device / reconnect.
   * `since` = ISO timestamp cursor (exclusive). Defaults to last ~7 days if omitted.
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
      updatedAt: { gt: sinceDate },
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
          updatedAt: { gt: sinceDate },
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
          updatedAt: { gt: sinceDate },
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
    const cursor =
      stamps.length > 0
        ? new Date(Math.max(...stamps)).toISOString()
        : new Date().toISOString();

    return {
      serverTime: new Date().toISOString(),
      since: sinceDate.toISOString(),
      cursor,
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
    actorId: string | null
  ): Promise<{ conflict?: ConflictRow }> {
    const p = op.payload || {};
    switch (op.type) {
      case "patient.upsert": {
        const id = String(p.id || "");
        const data = {
          name: String(p.name || "Unknown"),
          nameBn: p.nameBn ? String(p.nameBn) : undefined,
          phone: p.phone ? String(p.phone) : undefined,
          ageYears: typeof p.ageYears === "number" ? p.ageYears : undefined,
          sex: p.sex ? String(p.sex) : undefined,
          allergies: Array.isArray(p.allergies) ? (p.allergies as string[]) : [],
          conditions: Array.isArray(p.conditions) ? (p.conditions as string[]) : [],
          ownerDoctorId: actorId || undefined,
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
            // Prefer terminal "done" from either side
            const clientStatus = String(p.status || "waiting");
            if (!(clientStatus === "done" && existing.status !== "done")) {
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
              status: String(p.status || "waiting"),
              feeBdt: typeof p.feeBdt === "number" ? p.feeBdt : undefined,
              visitDate,
            },
            update: {
              status: String(p.status || "waiting"),
              feeBdt: typeof p.feeBdt === "number" ? p.feeBdt : undefined,
            },
          });
        } else {
          await this.prisma.queueItem.create({
            data: {
              chamberId,
              patientId,
              serial,
              status: String(p.status || "waiting"),
              feeBdt: typeof p.feeBdt === "number" ? p.feeBdt : undefined,
              visitDate,
            },
          });
        }
        return {};
      }
      case "prescription.sign": {
        const patientId = String(p.patientId || "");
        const doctorId = String(p.doctorId || actorId || "");
        if (!patientId || !doctorId) throw new Error("prescription.sign requires patientId + doctorId");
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
        const lines = Array.isArray(p.lines) ? (p.lines as Record<string, unknown>[]) : [];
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
            signedAt: new Date(),
            shareToken: p.shareToken ? String(p.shareToken) : undefined,
            verifyCode: p.verifyCode ? String(p.verifyCode) : undefined,
            lines: {
              create: lines.map((line, i) => ({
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
