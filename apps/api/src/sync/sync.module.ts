import {
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import { IsArray, IsIn, IsObject, IsOptional, IsString, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { randomBytes } from "node:crypto";
import { Prisma, PrescriptionStatus, Role, User } from "@prisma/client";
import { AuthModule } from "../auth/auth.module";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { allocateQueueSerial, isUniqueViolation, withSerialRetry } from "../common/queue-serial";
import { assertChamberAccess } from "../common/clinic-scope";
import { conflictScopeFor } from "../common/conflict-scope";
import { asDate, clinicDay } from "../appointments/follow-up";
import { todayVisitDateCandidates, visitDateFromClient } from "../common/visit-date";
import { birthFields } from "../patients/birth";
import { CLINICAL_FIELDS, offlineRxAccess, patientAccess, patientFor, patientWhereFor } from "../patients/patient-access";
import { callNextIfAutomatic, frontPosition, lockQueue, markLeftRoom, markRoomIn } from "../queue/queue-flow";
import { pullCursor, pullPage } from "./pull-page";
import { loadEffectiveOrgControls, offlineRxLimit } from "../org/org.module";
import { featureOn, lockedSpecialtySection } from "../org/feature-locks";
import { PrismaService } from "../prisma/prisma.service";
import { RealtimeService } from "../realtime/realtime.service";
import { parseContentV2, toLegacy } from "../prescriptions/content";
import { recordVaccines } from "../vaccines/from-prescription";
import { DoctorGroupsModule, DoctorGroupsService } from "../doctor-groups/doctor-groups.module";
import { DoctorItemsModule, DoctorItemsService } from "../doctor-items/doctor-items.module";
import { RxDraftsModule, RxDraftsService, type DraftResult } from "../rx-drafts/rx-drafts.module";
import { AppointmentsModule, AppointmentsService } from "../appointments/appointments.module";

class SyncOpDto {
  @IsString() id!: string;
  @IsString() type!: string;
  @IsObject() payload!: Record<string, unknown>;
  @IsOptional() @IsString() createdAt?: string;
  /** Client outbox bookkeeping — ignored by the server. */
  @IsOptional() attempts?: number;
  @IsOptional() @IsString() lastError?: string;
}

class SyncPushDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncOpDto)
  ops!: SyncOpDto[];
}

class ResolveConflictDto {
  @IsOptional()
  @IsIn(["acknowledged", "closed", "open"])
  status?: "acknowledged" | "closed" | "open";

  @IsOptional()
  @IsString()
  note?: string;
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

/** A temporary lock: the client keeps the op and tries again, without using up its tries. */
class HeldError extends Error {}

const PULL_QUEUE_INCLUDE = {
  patient: {
    select: {
      id: true,
      patientNo: true,
      name: true,
      nameBn: true,
      phone: true,
      ageYears: true,
      birthDate: true,
      birthPrecision: true,
      sex: true,
      weightKg: true,
      heightCm: true,
      bloodGroup: true,
      address: true,
      chronicMeds: true,
      allergies: true,
      conditions: true,
    },
  },
  appointment: { select: { time: true } },
} satisfies Prisma.QueueItemInclude;

/** Sends whoever is in the room back to the front of the queue. */
async function clearRoom(tx: Prisma.TransactionClient, day: { chamberId: string; visitDate: Date }, except?: string) {
  const where = { ...day, status: "current", ...(except ? { NOT: { id: except } } : {}) };
  const out = await tx.queueItem.findMany({ where, select: { patientId: true } });
  if (!out.length) return;
  // Work from an earlier day must not touch today's appointments.
  if (todayVisitDateCandidates().some((d) => d.getTime() === day.visitDate.getTime())) {
    await markLeftRoom(tx, day.chamberId, out.map((r) => r.patientId), "confirmed");
  }
  await tx.queueItem.updateMany({ where, data: { status: "waiting", position: await frontPosition(tx, day) } });
}

function normalizeQueueStatus(raw: unknown): string {
  const s = String(raw || "waiting").trim().toLowerCase();
  // Seed + older clients used "called"; doctor/assistant UI use "current".
  if (s === "called" || s === "in_consult" || s === "in-consult" || s === "consult") {
    return "current";
  }
  if (s === "completed" || s === "finished") return "done";
  if (s === "waiting" || s === "current" || s === "done" || s === "skipped") return s;
  // Unknown statuses collapse to waiting — never persist free-text.
  return "waiting";
}

@Controller("sync")
class SyncController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly doctorGroups: DoctorGroupsService,
    private readonly doctorItems: DoctorItemsService,
    private readonly appointments: AppointmentsService,
    private readonly rxDrafts: RxDraftsService,
    private readonly realtime: RealtimeService,
  ) {}

  @Get("status")
  async status() {
    return {
      service: "clinical-os-sync",
      ready: true,
      serverTime: new Date().toISOString(),
      features: ["push", "pull", "conflicts", "auth_required", "drafts"],
      policy: {
        patients: "last_write_wins",
        queue: "last_write_wins",
        prescriptions: "signed_immutable_idempotent",
        drafts: "keep_both",
      },
    };
  }

  /**
   * Sync conflict cases for admin resolution.
   * `status` filter: open (default) | acknowledged | closed | all
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  @Get("conflicts")
  async conflicts(
    @Req() req: { user: User },
    @Query("take") take?: string,
    @Query("page") page?: string,
    @Query("status") status?: string
  ) {
    const limit = Math.min(Math.max(Number(take) || 25, 1), 100);
    const pageN = Math.max(1, Number(page) || 1);
    const skip = (pageN - 1) * limit;
    const st = (status || "open").toLowerCase();
    const statusWhere =
      st === "all"
        ? {}
        : { status: st === "acknowledged" || st === "closed" ? st : "open" };
    const scope = await conflictScopeFor(this.prisma, req.user);
    const where = { ...statusWhere, ...scope };

    const [total, cases] = await this.prisma.$transaction([
      this.prisma.syncConflictCase.count({ where }),
      this.prisma.syncConflictCase.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        skip,
        include: {
          resolvedBy: { select: { id: true, fullName: true, role: true } },
        },
      }),
    ]);

    return {
      total,
      page: pageN,
      take: limit,
      pageCount: Math.max(1, Math.ceil(total / limit)),
      conflicts: cases.map((c) => ({
        id: c.id,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        opId: c.opId,
        entityType: c.entityType,
        entityId: c.entityId,
        resolution: c.conflictKind,
        reason: c.reason,
        status: c.status,
        adminNote: c.adminNote,
        resolvedAt: c.resolvedAt,
        resolvedBy: c.resolvedBy,
        sourceAuditId: c.sourceAuditId,
      })),
      serverTime: new Date().toISOString(),
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @Patch("conflicts/:id")
  async resolveConflict(
    @Req() req: { user: User },
    @Param("id") id: string,
    @Body() dto: ResolveConflictDto
  ) {
    const existing = await this.prisma.syncConflictCase.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Conflict case not found");
    const visible = await this.prisma.syncConflictCase.findFirst({
      where: { id, ...(await conflictScopeFor(this.prisma, req.user)) },
      select: { id: true },
    });
    if (!visible) throw new NotFoundException("Conflict case not found");

    const nextStatus = dto.status || "acknowledged";
    const updated = await this.prisma.syncConflictCase.update({
      where: { id },
      data: {
        status: nextStatus,
        adminNote: dto.note?.trim() || existing.adminNote,
        resolvedById: nextStatus === "open" ? null : req.user.id,
        resolvedAt: nextStatus === "open" ? null : new Date(),
      },
      include: {
        resolvedBy: { select: { id: true, fullName: true, role: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        action: "sync.conflict.resolve",
        entityType: "SyncConflictCase",
        entityId: id,
        meta: {
          status: nextStatus,
          note: dto.note || null,
          priorStatus: existing.status,
        },
      },
    });

    return updated;
  }

  /**
   * Accept offline outbox ops (JWT required).
   * Conflict policy: LWW by updatedAt; signed Rx create is idempotent by id.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  @Post("push")
  async push(@Req() req: { user: User }, @Body() body: SyncPushDto) {
    const controls = await loadEffectiveOrgControls(this.prisma, req.user);
    if (!controls.syncPushEnabled) {
      throw new ServiceUnavailableException(
        "Sync push is temporarily locked by Super Admin or your clinic plan"
      );
    }
    const actorId = req.user.id;
    const ackedIds: string[] = [];
    const errors: { id: string; message: string; held?: boolean }[] = [];
    // A change to a held prescription waits behind it, or both would end up signed.
    const heldRx = new Set<string>();
    const conflicts: ConflictRow[] = [];
    const chambers = new Set<string>();
    const patients = new Set<string>();
    const drafts: (DraftResult & { opId: string })[] = [];

    for (const op of body.ops || []) {
      try {
        if (op.type === "prescription.sign" && heldRx.has(String(op.payload?.previousId || ""))) {
          throw new HeldError("Waiting for the earlier copy of this prescription");
        }
        // Drafts are frequent and private: no audit row each.
        if (op.type === "rxDraft.put" || op.type === "rxDraft.delete") {
          if (req.user.role !== Role.DOCTOR) throw new Error("Only doctors have prescription drafts");
          const r = await this.rxDrafts.apply(req.user, op.type === "rxDraft.put" ? "put" : "delete", op.payload || {});
          drafts.push({ opId: op.id, ...r });
          ackedIds.push(op.id);
          continue;
        }
        const result = await this.applyOp(op, actorId, req.user, controls);
        ackedIds.push(op.id);
        if (result.chamberId) chambers.add(result.chamberId);
        if (result.patientId) patients.add(result.patientId);
        if (result.conflict) conflicts.push(result.conflict);
        const audit = await this.prisma.auditLog.create({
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
        if (result.conflict && result.conflict.resolution !== "idempotent_ack") {
          await this.prisma.syncConflictCase.create({
            data: {
              sourceAuditId: audit.id,
              opId: result.conflict.opId,
              entityType: result.conflict.entityType,
              entityId: result.conflict.entityId,
              conflictKind: result.conflict.resolution,
              reason: result.conflict.reason,
              status: "open",
            },
          });
        }
      } catch (err) {
        const held = err instanceof HeldError;
        if (held && op.type === "prescription.sign" && op.payload?.id) heldRx.add(String(op.payload.id));
        errors.push({
          id: op.id,
          message: err instanceof Error ? err.message : String(err),
          ...(held ? { held: true } : {}),
        });
      }
    }

    // Once per chamber and patient, however many changes came in. (Prescriptions signal by themselves.)
    for (const id of chambers) this.realtime.queueChanged(id, "appointments");
    for (const id of patients) void this.realtime.patientChanged(id);

    return {
      ackedIds,
      errors,
      conflicts,
      ...(drafts.length ? { drafts } : {}),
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
    @Query("take") take?: string,
    @Query("draftsSince") draftsSince?: string
  ) {
    const limit = Math.min(Math.max(Math.trunc(Number(take)) || 100, 1), 300);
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
    const isClinician =
      req.user.role === Role.DOCTOR || req.user.role === Role.ASSISTANT;
    const clinicAdmin = req.user.role === Role.ADMIN && Boolean(req.user.clinicId);
    const chamberIds = isClinician
      ? (
          await this.prisma.userChamber.findMany({
            where: { userId: req.user.id },
            select: { chamberId: true },
          })
        ).map((c) => c.chamberId)
      : clinicAdmin
        ? (
            await this.prisma.chamber.findMany({
              where: { users: { some: { user: { clinicId: req.user.clinicId as string } } } },
              select: { id: true },
            })
          ).map((c) => c.id)
        : [];

    const assistant = req.user.role === Role.ASSISTANT;
    // What they may open is what they keep on the computer.
    const scope = patientAccess(req.user);
    const patientWhere = (at?: Date): Prisma.PatientWhereInput => ({
      updatedAt: at ?? { gte: sinceDate },
      deletedAt: null,
      AND: [scope],
    });
    const orderBy = { updatedAt: "asc" } as const;

    // Clinicians with zero chamber memberships must not pull the whole org queue.
    const noQueue = (isClinician || clinicAdmin) && chamberIds.length === 0;
    const none = { rows: [], tail: null };
    const today = asDate(clinicDay(new Date()));
    const queueScope: Prisma.QueueItemWhereInput = {
      ...(chamberIds.length ? { chamberId: { in: chamberIds } } : {}),
      // A doctor gets today's whole queue; of earlier days, only the serials of patients they may open.
      patient: doctorId ? { AND: [{ deletedAt: null }, scope] } : { deletedAt: null },
    };
    const pages = await Promise.all([
      pullPage(limit, sinceDate, ({ take, at }) =>
        this.prisma.patient.findMany({
          where: patientWhere(at),
          orderBy,
          take,
          omit: assistant ? CLINICAL_FIELDS : {},
        }),
      ),
      // Tombstones only: the client drops the patient and never sees the name again.
      pullPage(limit, sinceDate, ({ take, at }) =>
        this.prisma.patient.findMany({
          // Wider than what is sent: the computer may hold a patient from a day they were open to this doctor.
          where: { ...patientWhere(at), deletedAt: { not: null }, AND: [offlineRxAccess(req.user)] },
          orderBy,
          take,
          select: { id: true, deletedAt: true, updatedAt: true },
        }),
      ),
      // Assistants do not read prescriptions, as on GET /prescriptions.
      assistant
        ? none
        : pullPage(limit, sinceDate, ({ take, at }) =>
            this.prisma.prescription.findMany({
              where: {
                updatedAt: at ?? { gte: sinceDate },
                status: { in: [PrescriptionStatus.SIGNED, PrescriptionStatus.SUPERSEDED] },
                patient: { deletedAt: null },
                ...(doctorId ? { doctorId } : {}),
                ...(clinicAdmin ? { doctor: { clinicId: req.user.clinicId } } : {}),
              },
              orderBy,
              take,
              include: {
                lines: { orderBy: { sortOrder: "asc" } },
                patient: { select: { id: true, name: true, phone: true } },
              },
            }),
          ),
      noQueue
        ? none
        : pullPage(limit, sinceDate, ({ take, at }) =>
            this.prisma.queueItem.findMany({
              where: {
                ...queueScope,
                updatedAt: at ?? { gte: sinceDate },
                // Serials booked for a later day are sent when it comes: the apps list what they get as today's.
                visitDate: { lte: today },
              },
              orderBy,
              take,
              include: PULL_QUEUE_INCLUDE,
            }),
          ),
    ] as const);
    const [patients, deletedPatients, prescriptions] = [pages[0].rows, pages[1].rows, pages[2].rows];
    const { cursor, hasMore } = pullCursor(pages, sinceDate);
    // Booked on an earlier day for today: older than the cursor, so sent beside the pages.
    const bookedEarlier =
      noQueue || hasMore
        ? []
        : await this.prisma.queueItem.findMany({
            where: { ...queueScope, appointmentId: { not: null }, visitDate: today, updatedAt: { lt: sinceDate } },
            orderBy,
            take: 500,
            include: PULL_QUEUE_INCLUDE,
          });
    const queue = [...bookedEarlier, ...pages[3].rows];
    // Drafts have their own revision, and only the doctor who wrote them gets them.
    const drafts = doctorId && draftsSince !== undefined ? await this.rxDrafts.changes(req.user, Number(draftsSince)) : undefined;

    return {
      serverTime: new Date().toISOString(),
      since: sinceDate.toISOString(),
      cursor,
      hasMore,
      policy: {
        patients: "last_write_wins",
        queue: "last_write_wins",
        prescriptions: "signed_immutable_idempotent",
      },
      patients: [
        ...patients,
        ...deletedPatients.map((p) => ({
          id: p.id,
          deletedAt: p.deletedAt?.toISOString() ?? null,
          updatedAt: p.updatedAt.toISOString(),
        })),
      ],
      prescriptions,
      queue: assistant ? queue.map((row) => ({ ...row, patient: patientFor(req.user, row.patient) })) : queue,
      ...(drafts ? { drafts } : {}),
    };
  }

  private clientStamp(op: SyncOpDto, payload: Record<string, unknown>): Date {
    const raw = payload.updatedAt || payload.authoredOn || op.createdAt;
    const d = raw ? new Date(String(raw)) : new Date(0);
    return Number.isNaN(d.getTime()) ? new Date(0) : d;
  }

  /** Doctors own their synced patients. Staff may only name a doctor they can already work with. */
  private async ownerDoctorForSync(user: User, rawOwner: unknown): Promise<string | undefined> {
    if (user.role === Role.DOCTOR) return user.id;
    const requested = rawOwner ? String(rawOwner) : "";
    if (requested) {
      const doctor = await this.prisma.user.findFirst({
        where: { id: requested, role: Role.DOCTOR, isActive: true },
        select: { id: true, clinicId: true },
      });
      if (!doctor) throw new Error("ownerDoctorId must be an active doctor");
      if (user.role === Role.ADMIN && user.clinicId && doctor.clinicId !== user.clinicId) {
        throw new Error("Owner doctor is outside your clinic");
      }
      if (user.role === Role.ASSISTANT) {
        const shared = await this.prisma.userChamber.findFirst({
          where: { userId: doctor.id, chamber: { users: { some: { userId: user.id } } } },
          select: { userId: true },
        });
        if (!shared) throw new Error("Owner doctor is outside your chambers");
      }
      return doctor.id;
    }
    if (user.role === Role.ASSISTANT) {
      const link = await this.prisma.userChamber.findFirst({
        where: { userId: user.id, chamber: { users: { some: { user: { role: Role.DOCTOR, isActive: true } } } } },
        select: { chamberId: true },
      });
      if (!link) return undefined;
      const doctor = await this.prisma.userChamber.findFirst({
        where: { chamberId: link.chamberId, user: { role: Role.DOCTOR, isActive: true } },
        select: { userId: true },
        orderBy: { userId: "asc" },
      });
      return doctor?.userId;
    }
    if (user.role === Role.ADMIN && user.clinicId) {
      const doctor = await this.prisma.user.findFirst({
        where: { clinicId: user.clinicId, role: Role.DOCTOR, isActive: true },
        select: { id: true },
        orderBy: { id: "asc" },
      });
      return doctor?.id;
    }
    return undefined;
  }

  private async applyOp(
    op: SyncOpDto,
    actorId: string,
    user: User,
    controls: Awaited<ReturnType<typeof loadEffectiveOrgControls>>,
  ): Promise<{ conflict?: ConflictRow; chamberId?: string; patientId?: string }> {
    const p = op.payload || {};
    switch (op.type) {
      case "patient.upsert": {
        if (!controls.patientRegisterEnabled) {
          throw new HeldError("Patient registration is temporarily locked by Super Admin or your clinic plan");
        }
        const id = String(p.id || "");
        const ownerDoctorId = await this.ownerDoctorForSync(user, p.ownerDoctorId);
        // Only overwrite array fields when the client explicitly sends them —
        // a partial upsert must not wipe allergies/conditions to [].
        // Assistants may not write these, as on PATCH /patients/:id.
        const clinical = (v: unknown) => (user.role !== Role.ASSISTANT && Array.isArray(v) ? (v as string[]) : undefined);
        const allergies = clinical(p.allergies);
        const conditions = clinical(p.conditions);
        const chronicMeds = clinical(p.chronicMeds);
        const base = {
          name: String(p.name || "Unknown"),
          nameBn: p.nameBn ? String(p.nameBn) : undefined,
          phone: p.phone ? String(p.phone) : undefined,
          sex: p.sex ? String(p.sex) : undefined,
          weightKg: typeof p.weightKg === "number" ? p.weightKg : undefined,
          heightCm: typeof p.heightCm === "number" ? p.heightCm : undefined,
          bloodGroup: p.bloodGroup ? String(p.bloodGroup) : undefined,
          address: p.address ? String(p.address) : undefined,
        };
        // Empty means "not known here", not "clear it": a partial copy must not wipe the age.
        const aged = { ageYears: p.ageYears ?? undefined, birthDate: p.birthDate || undefined, birthPrecision: p.birthPrecision };
        const createData = {
          ...base,
          ownerDoctorId,
          allergies: allergies ?? [],
          conditions: conditions ?? [],
          chronicMeds: chronicMeds ?? [],
        };
        // Ownership stays with the doctor already on the chart. A later sync must not reassign it.
        const updateData = {
          ...base,
          ...(allergies !== undefined ? { allergies } : {}),
          ...(conditions !== undefined ? { conditions } : {}),
          ...(chronicMeds !== undefined ? { chronicMeds } : {}),
        };
        if (id) {
          const existing = await this.prisma.patient.findUnique({ where: { id } });
          if (existing) {
            const visible = await this.prisma.patient.findFirst({
              where: { AND: [{ id }, patientWhereFor(user, this.clientStamp(op, p))] },
              select: { id: true },
            });
            if (!visible && !existing.deletedAt) throw new Error("Patient is outside your access");
          }
          if (existing?.deletedAt) {
            return {
              conflict: {
                opId: op.id,
                type: op.type,
                entityType: "Patient",
                entityId: id,
                reason: "This patient was deleted",
                resolution: "server_wins",
                serverUpdatedAt: existing.updatedAt.toISOString(),
              },
            };
          }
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
            create: { id, ...createData, ...birthFields(aged) },
            update: { ...updateData, ...birthFields(aged, existing) },
          });
          return { patientId: id };
        }
        const created = await this.prisma.patient.create({ data: { ...createData, ...birthFields(aged) } });
        return { patientId: created.id };
      }
      case "queue.upsert": {
        if (!controls.queueEnabled) {
          throw new Error("The queue is temporarily locked by Super Admin or your clinic plan");
        }
        const chamberId = String(p.chamberId || "");
        const patientId = String(p.patientId || "");
        if (!chamberId || !patientId) throw new Error("queue.upsert requires chamberId + patientId");
        await assertChamberAccess(this.prisma, user, chamberId);
        const visiblePatient = await this.prisma.patient.findFirst({
          // A change to a serial of an earlier day may arrive late: that serial is enough.
          where: {
            id: patientId,
            deletedAt: null,
            OR: [patientAccess(user), ...(p.id ? [{ queueItems: { some: { id: String(p.id), chamberId } } }] : [])],
          },
          select: { id: true },
        });
        if (!visiblePatient) throw new Error("Patient is outside your access");
        // Without a day, a new row belongs to the day it was written offline.
        const written = this.clientStamp(op, p);
        const visitDate = visitDateFromClient(p.visitDate, written.getTime() > 0 && written.getTime() < Date.now() ? written : new Date());
        const status = normalizeQueueStatus(p.status);
        if (typeof p.feeBdt === "number" && (!Number.isInteger(p.feeBdt) || p.feeBdt < 0)) {
          throw new Error("feeBdt must be a whole taka amount of 0 or more");
        }
        const feeBdt = typeof p.feeBdt === "number" ? p.feeBdt : undefined;
        let clientSerial = typeof p.serial === "number" ? p.serial : null;
        const existingId = p.id ? String(p.id) : null;
        const vitalsJson =
          p.vitalsJson && typeof p.vitalsJson === "object"
            ? (p.vitalsJson as Prisma.InputJsonValue)
            : p.vitals && typeof p.vitals === "object"
              ? (p.vitals as Prisma.InputJsonValue)
              : undefined;
        let touched = chamberId;
        const existing = existingId ? await this.prisma.queueItem.findUnique({ where: { id: existingId } }) : null;
        if (existingId && existing) {
          await assertChamberAccess(this.prisma, user, existing.chamberId);
          const stale = existing.updatedAt > this.clientStamp(op, p);
          if (stale && !(status === "done" && existing.status !== "done")) {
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
          touched = existing.chamberId;
          await this.prisma.$transaction(async (tx) => {
            await lockQueue(tx, existing.chamberId);
            const now = await tx.queueItem.findUniqueOrThrow({ where: { id: existingId } });
            if (user.role === Role.ASSISTANT && status === "done" && now.status !== "current" && now.status !== "done") {
              throw new Error("Only the patient in the room can be marked done");
            }
            const day = { chamberId: now.chamberId, visitDate: now.visitDate };
            // Work from an earlier day must not touch today's appointments or call anyone.
            const today = todayVisitDateCandidates().some((d) => d.getTime() === now.visitDate.getTime());
            if (status === "current") await clearRoom(tx, day, existingId);
            const back = status === "waiting" && now.status !== "waiting";
            const entering = status === "current" && now.status !== "current";
            await tx.queueItem.update({
              where: { id: existingId },
              data: {
                status,
                // A late "done" only finishes the visit; the newer fee and vitals stay.
                ...(stale ? {} : { feeBdt, ...(vitalsJson !== undefined ? { vitalsJson } : {}) }),
                ...(back ? { position: await frontPosition(tx, day) } : {}),
                // Replayed later: not read aloud now.
                ...(entering ? { calledAt: null } : {}),
              },
            });
            if (!today) return;
            if (entering) await markRoomIn(tx, day.chamberId, now.patientId);
            else if (now.status === "current" && status !== "current") {
              await markLeftRoom(tx, day.chamberId, [now.patientId], status === "done" ? "completed" : "confirmed");
              if (status === "done" || status === "skipped") await callNextIfAutomatic(tx, day);
            }
          });
        } else {
          await withSerialRetry(async () => {
            await this.prisma.$transaction(async (tx) => {
              await lockQueue(tx, chamberId);
              const already = await tx.queueItem.findFirst({
                where: {
                  chamberId,
                  patientId,
                  visitDate,
                  status: { in: ["waiting", "current"] },
                },
                select: { id: true, status: true, appointmentId: true },
              });
              if (already?.appointmentId && already.status === "waiting") {
                // Booked, so the serial is there already: the desk's entry fills it in.
                if (user.role === Role.ASSISTANT && status === "done") throw new Error("Only the patient in the room can be marked done");
                if (status === "current") await clearRoom(tx, { chamberId, visitDate });
                const paid = feeBdt !== undefined && (await tx.visitFeeReceipt.count({ where: { queueItemId: already.id, status: "ISSUED" } })) > 0;
                await tx.queueItem.update({
                  where: { id: already.id },
                  data: { feeBdt: paid ? undefined : feeBdt, vitalsJson, ...(status === "waiting" ? {} : { status }), ...(status === "current" ? { calledAt: null } : {}) },
                });
                if (status === "current" && todayVisitDateCandidates().some((d) => d.getTime() === visitDate.getTime())) {
                  await markRoomIn(tx, chamberId, patientId);
                }
                return;
              }
              if (already) throw new Error("Patient is already in today's queue");
              if (status === "current") await clearRoom(tx, { chamberId, visitDate });
              const serial =
                clientSerial ?? (await allocateQueueSerial(tx, chamberId, visitDate));
              try {
                await tx.queueItem.create({
                  data: {
                    ...(existingId ? { id: existingId } : {}),
                    chamberId,
                    patientId,
                    serial,
                    status,
                    feeBdt,
                    vitalsJson,
                    visitDate,
                  },
                });
              } catch (err) {
                if (isUniqueViolation(err) && clientSerial != null) clientSerial = null;
                throw err;
              }
              if (status === "current" && todayVisitDateCandidates().some((d) => d.getTime() === visitDate.getTime())) {
                await markRoomIn(tx, chamberId, patientId);
              }
            });
          });
        }
        return { chamberId: touched };
      }
      case "prescription.sign": {
        const patientId = String(p.patientId || "");
        // Always bind signed Rx to the authenticated doctor (ignore spoofed payload doctorId)
        const doctorId = actorId;
        if (!patientId) throw new Error("prescription.sign requires patientId");
        if (user.role !== Role.DOCTOR) {
          throw new Error("Only doctors can push signed prescriptions");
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
        if (!controls.prescriptionSignEnabled) {
          throw new HeldError("Prescription signing is temporarily locked by Super Admin or your clinic plan");
        }
        // Also a patient deleted meanwhile: a prescription written offline is never lost.
        const patient = await this.prisma.patient.findFirst({
          where: { AND: [{ id: patientId }, offlineRxAccess(user)] },
        });
        if (!patient) throw new Error(`Unknown patient ${patientId} — sync patient.upsert first`);
        if (p.chamberId) await assertChamberAccess(this.prisma, user, String(p.chamberId));

        const signedAt = p.signedAt ? new Date(String(p.signedAt)) : new Date();
        // v2 content from the new editor: checked like POST /prescriptions/sign (throws on a bad shape).
        const content = p.content ? parseContentV2(p.content) : null;
        const legacy = content ? toLegacy(content, clinicDay(Number.isNaN(signedAt.getTime()) ? new Date() : signedAt)) : null;
        const pushed = Array.isArray(p.lines) ? (p.lines as Record<string, unknown>[]) : [];
        const lines = pushed.length || !legacy ? pushed : (legacy.lines as unknown as Record<string, unknown>[]);
        if (!lines.length && !content) throw new Error("prescription.sign requires at least one line");
        // Same limit as POST /prescriptions/sign, whichever list carries the medicines.
        const most = await offlineRxLimit(this.prisma, signedAt);
        if (Math.max(lines.length, legacy?.lines.length ?? 0) > most) {
          throw new Error(`Prescription limited to ${most} medicine lines by Super Admin`);
        }
        const lockedSection = lockedSpecialtySection(content, controls);
        if (lockedSection) throw new HeldError(`${lockedSection} is locked by Super Admin or your clinic plan`);

        const clientShare = p.shareToken ? String(p.shareToken) : "";
        const clientVerify = p.verifyCode ? String(p.verifyCode) : "";
        const previousId = p.previousId ? String(p.previousId) : "";
        let signed: { id: string; chamberId: string | null; signedAt: Date | null } | undefined;
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const shareToken = clientShare || randomBytes(16).toString("hex");
          const verifyCode = (clientVerify || randomBytes(8).toString("hex")).toUpperCase();
          try {
            signed = await this.prisma.$transaction(async (tx) => {
              if (previousId) {
                await tx.prescription.updateMany({
                  where: {
                    id: previousId,
                    doctorId,
                    patientId,
                    status: PrescriptionStatus.SIGNED,
                  },
                  data: { status: PrescriptionStatus.SUPERSEDED },
                });
              }
              await recordVaccines(tx, { doctorId, patientId, content, previousId, signedAt: Number.isNaN(signedAt.getTime()) ? undefined : signedAt });
              return tx.prescription.create({
                data: {
                  id: rxId,
                  patientId,
                  doctorId,
                  chamberId: p.chamberId ? String(p.chamberId) : undefined,
                  chiefComplaint: p.chiefComplaint ? String(p.chiefComplaint) : legacy?.chiefComplaint || undefined,
                  diagnosis: p.diagnosis ? String(p.diagnosis) : legacy?.diagnosis || undefined,
                  advice: p.advice ? String(p.advice) : legacy?.advice || undefined,
                  adviceBn: p.adviceBn ? String(p.adviceBn) : legacy?.adviceBn || undefined,
                  followUpDate: p.followUpDate ? String(p.followUpDate) : legacy?.followUpDate || undefined,
                  ...(content ? { content: content as unknown as Prisma.InputJsonObject, schemaVersion: 2 } : {}),
                  status: PrescriptionStatus.SIGNED,
                  signedAt: Number.isNaN(signedAt.getTime()) ? new Date() : signedAt,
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
            });
            break;
          } catch (err) {
            const canRetry = !clientShare && !clientVerify && isUniqueViolation(err) && attempt < 4;
            if (!canRetry) throw err;
          }
        }
        if (!signed) throw new Error("Could not allocate a prescription verify code");
        // The follow-up appointment (A-01); the prescription is saved either way.
        // None for a deleted patient: deleting cancelled their bookings.
        if (controls.appointmentsEnabled && !patient.deletedAt) {
          await this.appointments
            .fromPrescription({
              doctorId,
              patientId,
              chamberId: signed.chamberId,
              prescriptionId: signed.id,
              signedAt: signed.signedAt ?? new Date(),
              dates: [legacy?.followUpDate, p.followUpDate],
              previousId: previousId || undefined,
            })
            .catch((e) => console.error("follow-up appointment failed", signed.id, e));
        }
        return {};
      }
      case "doctorGroup.upsert":
      case "doctorGroup.delete":
      case "doctorGroup.used": {
        if (user.role !== Role.DOCTOR) throw new Error("Only doctors have groups and templates");
        if (!featureOn(controls, "doctorItems")) {
          // Counting a use happens by itself; there is nothing to keep waiting.
          if (op.type === "doctorGroup.used") return {};
          throw new HeldError("Templates and My items are locked by Super Admin or your clinic plan");
        }
        const r =
          op.type === "doctorGroup.upsert"
            ? await this.doctorGroups.upsert(actorId, p)
            : op.type === "doctorGroup.delete"
              ? await this.doctorGroups.remove(actorId, p)
              : await this.doctorGroups.used(actorId, op.id, p);
        if (!r.conflict) return {};
        return {
          conflict: {
            opId: op.id,
            type: op.type,
            entityType: "DoctorGroup",
            entityId: String(p.id || ""),
            reason: r.conflict.reason,
            // A stale group edit is expected with two computers: acknowledged, not a case to review.
            resolution: "idempotent_ack",
          },
        };
      }
      case "doctorItem.put":
      case "doctorItem.delete":
      case "doctorItem.used": {
        if (user.role !== Role.DOCTOR) throw new Error("Only doctors have saved terms and doses");
        // The editor records these by itself. While locked they stay on the doctor's computer.
        if (!featureOn(controls, "doctorItems")) return {};
        const r =
          op.type === "doctorItem.put"
            ? await this.doctorItems.put(actorId, p)
            : op.type === "doctorItem.delete"
              ? await this.doctorItems.remove(actorId, p)
              : await this.doctorItems.used(actorId, op.id, p);
        if (!r.conflict) return {};
        return {
          conflict: {
            opId: op.id,
            type: op.type,
            entityType: "DoctorItem",
            entityId: `${String(p.kind || "")}:${String(p.key || "")}`.slice(0, 300),
            reason: r.conflict.reason,
            resolution: "idempotent_ack",
          },
        };
      }
      case "ping":
        return {};
      default:
        throw new Error(`Unknown sync op type: ${op.type}`);
    }
  }
}

@Module({
  imports: [AuthModule, DoctorGroupsModule, DoctorItemsModule, AppointmentsModule, RxDraftsModule],
  controllers: [SyncController],
})
export class SyncModule {}
