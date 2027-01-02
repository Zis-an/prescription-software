import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Prisma, PrescriptionStatus, Role, type User } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { asDate, clinicDay } from "../appointments/follow-up";
import { OPEN_STATUSES, payable } from "../appointments/status";
import { assertChamberAccess as assertClinicChamberAccess } from "../common/clinic-scope";
import { allocateQueueSerial, withSerialRetry } from "../common/queue-serial";
import { todayVisitDate, todayVisitDateCandidates } from "../common/visit-date";
import { patientWhereFor } from "../patients/patient-access";
import { assertFeature } from "../org/feature-locks";
import { loadEffectiveOrgControls, loadOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";
import { RealtimeService } from "../realtime/realtime.service";
import { giveMissingSerials } from "./booked-serial";
import { called, callNextIfAutomatic, frontPosition, lockQueue, markLeftRoom, markRoomIn } from "./queue-flow";
import {
  DEFAULT_SETUP,
  feeFor,
  MAX_SETUP_CHARS,
  movedOrder,
  normalizeSetup,
  pauseActive,
  publicName,
  QUEUE_ORDER,
  type QueueSetupConfig,
  type VisitType,
} from "./queue-rules";
import { RateLimiter } from "../common/rate-limit";
import { isBangla } from "./bangla-names";
import { callLines, GREETING, prepareVoice, spokenName, textLines, voiceAvailable, voiceScript, type Part, type Spoken } from "./queue-voice";
import { dropUnusedVideos, keepVideo } from "./screen-video";

export const QUEUE_STATUSES = ["waiting", "current", "done", "skipped"] as const;
type QueueStatus = (typeof QUEUE_STATUSES)[number];

function normalizeQueueStatus(raw: unknown): QueueStatus {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "called" || s === "in_consult" || s === "in-consult" || s === "consult") {
    return "current";
  }
  if (s === "completed" || s === "finished") return "done";
  if ((QUEUE_STATUSES as readonly string[]).includes(s)) return s as QueueStatus;
  throw new BadRequestException(`Invalid queue status "${String(raw)}". Use waiting|current|done|skipped`);
}

const PATIENT_QUEUE_SELECT = {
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
} as const;

/** `appointment` is set when the serial came with a booking. */
const WITH_PATIENT = { patient: { select: PATIENT_QUEUE_SELECT }, appointment: { select: { time: true } } } as const;
type Row = Prisma.QueueItemGetPayload<{ include: typeof WITH_PATIENT }>;

const newKey = () => randomBytes(18).toString("base64url");

@Injectable()
export class QueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly limits: RateLimiter,
  ) {}

  async assertChamberAccess(user: User, chamberId: string) {
    await assertClinicChamberAccess(this.prisma, user, chamberId);
  }

  private async assertCanChange(user: User, chamberId: string) {
    const controls = await loadEffectiveOrgControls(this.prisma, user);
    if (!controls.queueEnabled) {
      throw new ServiceUnavailableException("The queue is temporarily locked by Super Admin or your clinic plan");
    }
    await this.assertChamberAccess(user, chamberId);
  }

  private async rowFor(user: User, id: string) {
    const row = await this.prisma.queueItem.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Queue item not found");
    await this.assertCanChange(user, row.chamberId);
    return row;
  }

  /**
   * Fills the visit type where staff did not choose one: a follow-up when a
   * doctor of this chamber prescribed for the patient before they joined the queue.
   */
  private async withVisitType(chamberId: string, rows: Row[]) {
    const unset = rows.filter((r) => !r.visitType).map((r) => r.patientId);
    const firstRx = new Map<string, Date>();
    if (unset.length) {
      const seen = await this.prisma.prescription.groupBy({
        by: ["patientId"],
        where: {
          patientId: { in: unset },
          status: { not: PrescriptionStatus.DRAFT },
          signedAt: { not: null },
          doctor: { chambers: { some: { chamberId } } },
        },
        _min: { signedAt: true },
      });
      for (const s of seen) if (s._min.signedAt) firstRx.set(s.patientId, s._min.signedAt);
    }
    return rows.map((r) => {
      const first = firstRx.get(r.patientId);
      const guessed: VisitType = first && first < r.createdAt ? "followup" : "new";
      return { ...r, visitType: r.visitType ?? guessed };
    });
  }

  /**
   * The fee after a change of visit type: the chamber's fee for the new type,
   * unless staff set their own amount or it is already paid. Undefined = keep.
   */
  private async feeAfterTypeChange(id: string, type: string): Promise<number | undefined> {
    const row = await this.prisma.queueItem.findUnique({
      where: { id },
      include: { ...WITH_PATIENT, chamber: { select: { feeBdt: true, feeFollowupBdt: true, feeReportBdt: true } } },
    });
    if (!row) return undefined;
    const paid = await this.prisma.visitFeeReceipt.count({ where: { queueItemId: id, status: "ISSUED" } });
    if (paid) return undefined;
    const [was] = await this.withVisitType(row.chamberId, [row]);
    if (was.visitType === type) return undefined;
    if (row.feeBdt != null && row.feeBdt !== feeFor(row.chamber, was.visitType)) return undefined;
    return feeFor(row.chamber, type);
  }

  private async one(id: string) {
    const row = await this.prisma.queueItem.findUniqueOrThrow({ where: { id }, include: WITH_PATIENT });
    return (await this.withVisitType(row.chamberId, [row]))[0];
  }

  /** Today's queue in calling order. */
  async list(user: User, chamberId: string) {
    await this.assertChamberAccess(user, chamberId);
    // The list still shows when this fails; the next load tries again.
    const gave = await giveMissingSerials(this.prisma, chamberId).catch((e) => console.error("booked serials failed", chamberId, e));
    if (gave) this.realtime.queueChanged(chamberId, "appointments");
    const rows = await this.prisma.queueItem.findMany({
      where: { chamberId, visitDate: { in: todayVisitDateCandidates() }, patient: { deletedAt: null } },
      orderBy: QUEUE_ORDER,
      include: WITH_PATIENT,
    });
    return this.withVisitType(chamberId, rows);
  }

  /** The announcement pausing visits, while it holds. */
  private async pauseOf(chamberId: string) {
    const p = await this.prisma.queuePause.findUnique({ where: { chamberId } });
    if (!pauseActive(p)) return null;
    return { text: p!.text, textBn: p!.textBn, startedAt: p!.startedAt.toISOString(), until: p!.until?.toISOString() ?? null, speak: p!.speak };
  }

  /** Shows an announcement on the screen and pauses visits: for `minutes`, or until resumed (null). */
  async pause(user: User, dto: { chamberId: string; text: string; textBn?: string; minutes?: number | null; speak?: boolean }) {
    await this.assertCanChange(user, dto.chamberId);
    const text = dto.text.trim();
    if (!text) throw new BadRequestException("Write the announcement");
    const data = {
      text,
      textBn: dto.textBn?.trim() ?? "",
      startedAt: new Date(),
      until: dto.minutes ? new Date(Date.now() + dto.minutes * 60_000) : null,
      speak: dto.speak ?? true,
    };
    await this.prisma.queuePause.upsert({ where: { chamberId: dto.chamberId }, create: { chamberId: dto.chamberId, ...data }, update: data });
    this.realtime.queueChanged(dto.chamberId);
    return this.pauseOf(dto.chamberId);
  }

  /** Ends the pause: visits go on. */
  async resume(user: User, chamberId: string) {
    await this.assertCanChange(user, chamberId);
    await this.prisma.queuePause.deleteMany({ where: { chamberId } });
    this.realtime.queueChanged(chamberId);
    return null;
  }

  /** Everything the queue page shows: the queue, and today's booked patients without a serial (the doctor has several chambers and the booking names none). */
  async board(user: User, chamberId: string) {
    // First: it gives today's bookings their serials.
    const rows = await this.list(user, chamberId);
    const [setup, booked, pause] = await Promise.all([
      this.prisma.queueSetup.findUnique({ where: { chamberId }, select: { updatedAt: true } }),
      this.prisma.appointment.findMany({
        where: this.bookedToday(user, chamberId),
        orderBy: [{ time: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
        select: {
          id: true,
          patientId: true,
          time: true,
          visitType: true,
          patient: { select: { id: true, patientNo: true, name: true, nameBn: true, phone: true, ageYears: true, birthDate: true, birthPrecision: true, sex: true } },
        },
      }),
      this.pauseOf(chamberId),
    ]);
    const here = new Set(rows.map((r) => r.patientId));
    const expected = booked.filter((b) => !here.has(b.patientId) && here.add(b.patientId));
    return {
      rows,
      booked: expected.map((b) => ({
        id: b.id,
        time: b.time,
        visitType: b.visitType ?? "followup",
        patient: b.patient,
      })),
      setupVersion: setup?.updatedAt.toISOString() ?? "",
      pause,
      serverTime: new Date().toISOString(),
    };
  }

  /** Today's open appointments for this chamber, as the queue page lists them. */
  private bookedToday(user: User, chamberId: string): Prisma.AppointmentWhereInput {
    return {
      status: { in: OPEN_STATUSES },
      date: asDate(clinicDay(new Date())),
      patient: { deletedAt: null },
      // A doctor's bookings without a chamber show wherever that doctor works today.
      OR: [{ chamberId }, ...(user.role === Role.DOCTOR ? [{ chamberId: null }] : [])],
      ...(user.role === Role.DOCTOR ? { doctorId: user.id } : {}),
    };
  }

  /**
   * Saves the order of today's list. `items` are "q:<queue id>" (a waiting serial) or "a:<appointment id>"
   * (booked, no serial yet: it gets one here, in list order). Waiting rows left out keep their turn after the rest.
   */
  async saveOrder(user: User, chamberId: string, items: string[]) {
    await this.assertCanChange(user, chamberId);
    const ids: string[] = [];
    for (const item of items) {
      const id = item.slice(2);
      if (item.startsWith("q:")) {
        ids.push(id);
        continue;
      }
      const appt = await this.prisma.appointment.findFirst({
        where: { AND: [{ id }, this.bookedToday(user, chamberId)] },
        select: { patientId: true },
      });
      if (!appt) continue;
      const row = await this.create(user, { chamberId, patientId: appt.patientId }).catch((e: unknown) => {
        if (e instanceof ConflictException) return null; // already has a serial
        throw e;
      });
      if (row) ids.push(row.id);
    }
    await this.prisma.$transaction(async (tx) => {
      await lockQueue(tx, chamberId);
      const waiting = await tx.queueItem.findMany({
        where: { chamberId, visitDate: { in: todayVisitDateCandidates() }, status: "waiting" },
        orderBy: QUEUE_ORDER,
        select: { id: true, position: true },
      });
      const have = new Set(waiting.map((r) => r.id));
      const order = [...new Set(ids)].filter((id) => have.has(id));
      const placed = new Set(order);
      order.push(...waiting.map((r) => r.id).filter((id) => !placed.has(id)));
      const was = new Map(waiting.map((r) => [r.id, r.position]));
      for (const [i, rowId] of order.entries()) {
        if (was.get(rowId) !== i + 1) await tx.queueItem.update({ where: { id: rowId }, data: { position: i + 1 } });
      }
    });
    this.realtime.queueChanged(chamberId);
    return this.board(user, chamberId);
  }

  async create(
    user: User,
    dto: {
      chamberId: string;
      patientId: string;
      feeBdt?: number;
      vitalsJson?: Prisma.InputJsonObject;
      visitType?: string;
    }
  ) {
    await this.assertCanChange(user, dto.chamberId);
    const patient = await this.prisma.patient.findFirst({
      where: { AND: [{ id: dto.patientId }, patientWhereFor(user)] },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException("Patient not found");
    const chamber = await this.prisma.chamber.findUnique({
      where: { id: dto.chamberId },
      select: { feeBdt: true, feeFollowupBdt: true, feeReportBdt: true },
    });
    if (!chamber) throw new NotFoundException("Chamber not found");
    const visitDate = todayVisitDate();
    // A patient booked for today brings the visit type and fee agreed at booking.
    const booked = await this.prisma.appointment.findFirst({
      where: {
        patientId: dto.patientId,
        status: { in: OPEN_STATUSES },
        date: asDate(clinicDay(new Date())),
        OR: [{ chamberId: dto.chamberId }, { chamberId: null, doctor: { chambers: { some: { chamberId: dto.chamberId } } } }],
      },
      orderBy: { createdAt: "asc" },
      select: { visitType: true, feeBdt: true, discountBdt: true },
    });
    const visitType = dto.visitType ?? booked?.visitType ?? undefined;
    let type = visitType;
    if (!type) {
      const seen = await this.prisma.prescription.findFirst({
        where: {
          patientId: dto.patientId,
          status: { not: PrescriptionStatus.DRAFT },
          signedAt: { not: null },
          doctor: { chambers: { some: { chamberId: dto.chamberId } } },
        },
        select: { id: true },
      });
      type = seen ? "followup" : "new";
    }
    const sameType = !dto.visitType || dto.visitType === booked?.visitType;
    const bookedFee = booked && sameType ? payable(booked.feeBdt, booked.discountBdt) : undefined;
    const feeBdt = dto.feeBdt ?? bookedFee ?? feeFor(chamber, type);
    const row = await withSerialRetry(() =>
      this.prisma.$transaction(async (tx) => {
        await lockQueue(tx, dto.chamberId);
        const already = await tx.queueItem.findFirst({
          where: {
            chamberId: dto.chamberId,
            patientId: dto.patientId,
            visitDate: { in: todayVisitDateCandidates() },
            status: { in: ["waiting", "current"] },
          },
          select: { id: true, serial: true, status: true, appointmentId: true, vitalsJson: true, visitType: true },
        });
        if (already?.appointmentId && already.status === "waiting" && (dto.feeBdt !== undefined || dto.vitalsJson || dto.visitType)) {
          // Booked, so the serial is there: the desk adds the vitals and fee on arrival.
          // A paid fee stays, and so do vitals the desk left blank.
          const paid = await tx.visitFeeReceipt.count({ where: { queueItemId: already.id, status: "ISSUED" } });
          const retyped = dto.visitType && dto.visitType !== already.visitType ? await this.feeAfterTypeChange(already.id, dto.visitType) : undefined;
          const vitals = Object.fromEntries(Object.entries(dto.vitalsJson ?? {}).filter(([, v]) => v != null && v !== ""));
          const before = already.vitalsJson && typeof already.vitalsJson === "object" && !Array.isArray(already.vitalsJson) ? already.vitalsJson : {};
          return tx.queueItem.update({
            where: { id: already.id },
            data: {
              feeBdt: paid ? undefined : (dto.feeBdt ?? retyped),
              vitalsJson: Object.keys(vitals).length ? ({ ...before, ...vitals } as Prisma.InputJsonObject) : undefined,
              visitType: dto.visitType,
            },
          });
        }
        if (already) {
          throw new ConflictException(`This patient is already on today's queue · serial #${already.serial}`);
        }
        const serial = await allocateQueueSerial(tx, dto.chamberId, visitDate);
        return tx.queueItem.create({
          data: {
            chamberId: dto.chamberId,
            patientId: dto.patientId,
            serial,
            feeBdt,
            vitalsJson: dto.vitalsJson,
            visitType,
            visitDate,
            status: "waiting",
          },
        });
      })
    );
    this.realtime.queueChanged(dto.chamberId, "appointments");
    return this.one(row.id);
  }

  async update(
    user: User,
    id: string,
    body: { status?: string; silent?: boolean; feeBdt?: number; vitalsJson?: Prisma.InputJsonObject; visitType?: string }
  ) {
    const { chamberId } = await this.rowFor(user, id);
    const nextStatus = body.status !== undefined ? normalizeQueueStatus(body.status) : undefined;
    const feeBdt = body.feeBdt ?? (body.visitType ? await this.feeAfterTypeChange(id, body.visitType) : undefined);

    await this.prisma.$transaction(async (tx) => {
      await lockQueue(tx, chamberId);
      const existing = await tx.queueItem.findUniqueOrThrow({ where: { id } });
      if (user.role === Role.ASSISTANT && nextStatus === "done" && existing.status !== "current") {
        throw new BadRequestException("Only the patient in the room can be marked done");
      }
      const day = { chamberId, visitDate: existing.visitDate };
      if (nextStatus === "current") {
        // Only one "current" per chamber/day. The one sent back waits at the front.
        const out = await tx.queueItem.findMany({ where: { ...day, status: "current", NOT: { id } }, select: { patientId: true } });
        await markLeftRoom(tx, chamberId, out.map((r) => r.patientId), "confirmed");
        await tx.queueItem.updateMany({
          where: { ...day, status: "current", NOT: { id } },
          data: { status: "waiting", position: await frontPosition(tx, day) },
        });
      }
      const back = nextStatus === "waiting" && existing.status !== "waiting";
      // Bringing someone in from the queue is a call, so the screen and the voice announce it.
      // Opening them to write (`silent`) is not: with no call time, an earlier call is not read again either.
      const entering = nextStatus === "current" && existing.status !== "current";
      await tx.queueItem.update({
        where: { id },
        data: {
          status: nextStatus,
          feeBdt,
          vitalsJson: body.vitalsJson,
          visitType: body.visitType,
          ...(back ? { position: await frontPosition(tx, day) } : {}),
          ...(entering ? { calledAt: null } : {}),
          ...(entering && !body.silent ? called() : {}),
        },
      });
      if (entering) await markRoomIn(tx, chamberId, existing.patientId);
      else if (existing.status === "current" && nextStatus && nextStatus !== "current") {
        await markLeftRoom(tx, chamberId, [existing.patientId], nextStatus === "done" ? "completed" : "confirmed");
      }
      // Saving a prescription twice must not call two patients.
      if (
        (nextStatus === "done" || nextStatus === "skipped") &&
        existing.status === "current"
      ) {
        await callNextIfAutomatic(tx, day);
      }
    });
    this.realtime.queueChanged(chamberId, "appointments");
    return this.one(id);
  }

  /**
   * Calls a patient: the given one, or the next waiting (of one visit type).
   * Whoever was in the room is finished. Calling the patient in the room
   * announces them again. `currentId` is who the caller sees in the room; when
   * that is out of date nothing is called, so a double press cannot skip anyone.
   */
  async call(
    user: User,
    dto: { chamberId: string; id?: string; visitType?: string; currentId?: string | null }
  ) {
    await this.assertCanChange(user, dto.chamberId);
    if (await this.pauseOf(dto.chamberId)) throw new ConflictException("Visits are paused for an announcement. Resume first.");
    const before = await this.list(user, dto.chamberId);
    const typeOf = new Map(before.map((r) => [r.id, r.visitType]));

    const id = await this.prisma.$transaction(async (tx) => {
      await lockQueue(tx, dto.chamberId);
      const rows = await tx.queueItem.findMany({
        where: {
          chamberId: dto.chamberId,
          visitDate: { in: todayVisitDateCandidates() },
          status: { in: ["waiting", "current"] },
          // Only who the list shows: a hidden patient can be neither called nor seen in the room.
          patient: { deletedAt: null },
        },
        orderBy: QUEUE_ORDER,
      });
      const current = rows.find((r) => r.status === "current") ?? null;
      if (dto.currentId !== undefined && (dto.currentId || null) !== (current?.id ?? null)) {
        throw new ConflictException("The queue has just changed. Check it and call again.");
      }
      const target = dto.id
        ? rows.find((r) => r.id === dto.id)
        : rows.find((r) => r.status === "waiting" && (!dto.visitType || typeOf.get(r.id) === dto.visitType));
      if (!target) {
        throw new NotFoundException(dto.id ? "This patient is no longer waiting" : "Nobody is waiting");
      }
      if (current && current.id !== target.id) {
        await markLeftRoom(tx, dto.chamberId, [current.patientId], "completed");
        await tx.queueItem.updateMany({
          where: { chamberId: dto.chamberId, visitDate: current.visitDate, status: "current" },
          data: { status: "done" },
        });
      }
      await tx.queueItem.update({ where: { id: target.id }, data: called() });
      await markRoomIn(tx, dto.chamberId, target.patientId);
      return target.id;
    });
    this.realtime.queueChanged(dto.chamberId, "appointments");
    return this.one(id);
  }

  /** Moves a waiting patient next to another, and to the other lane when `visitType` is given. */
  async move(
    user: User,
    id: string,
    dto: { beforeId?: string; afterId?: string; visitType?: string }
  ) {
    const { chamberId, visitDate } = await this.rowFor(user, id);
    const feeBdt = dto.visitType ? await this.feeAfterTypeChange(id, dto.visitType) : undefined;
    await this.prisma.$transaction(async (tx) => {
      await lockQueue(tx, chamberId);
      const waiting = await tx.queueItem.findMany({
        where: { chamberId, visitDate, status: "waiting" },
        orderBy: QUEUE_ORDER,
        select: { id: true, position: true },
      });
      const ids = waiting.map((r) => r.id);
      const order = ids.includes(id) ? movedOrder(ids, id, dto) : null;
      if (!order) throw new ConflictException("The queue has just changed. Try the move again.");
      const was = new Map(waiting.map((r) => [r.id, r.position]));
      for (const [i, rowId] of order.entries()) {
        const visitType = rowId === id ? dto.visitType : undefined;
        if (was.get(rowId) !== i + 1 || visitType) {
          await tx.queueItem.update({
            where: { id: rowId },
            data: { position: i + 1, visitType, ...(visitType ? { feeBdt } : {}) },
          });
        }
      }
    });
    this.realtime.queueChanged(chamberId);
    return this.list(user, chamberId);
  }

  // Setup and the waiting-room screen

  private setupOut(row: { screenKey: string; config: unknown; updatedAt: Date }) {
    return { screenKey: row.screenKey, config: normalizeSetup(row.config), version: row.updatedAt.toISOString(), onlineVoice: voiceAvailable() };
  }

  async getSetup(user: User, chamberId: string) {
    await this.assertChamberAccess(user, chamberId);
    const row = await this.prisma.queueSetup.upsert({
      where: { chamberId },
      create: { chamberId, screenKey: newKey(), config: DEFAULT_SETUP },
      update: {},
    });
    return this.setupOut(row);
  }

  async saveSetup(user: User, chamberId: string, raw: unknown) {
    assertFeature(await loadEffectiveOrgControls(this.prisma, user), "queueScreen", "The queue display is locked by Super Admin or your clinic plan");
    await this.assertChamberAccess(user, chamberId);
    const config = normalizeSetup(raw);
    if (JSON.stringify(config).length > MAX_SETUP_CHARS) {
      throw new BadRequestException("The slide images are too large together. Remove one or use smaller images.");
    }
    const row = await this.prisma.queueSetup.upsert({
      where: { chamberId },
      create: { chamberId, screenKey: newKey(), config },
      update: { config },
    });
    await dropUnusedVideos(chamberId, config.videos.map((v) => v.src));
    this.realtime.queueChanged(chamberId);
    return this.setupOut(row);
  }

  /** Keeps an uploaded video for the chamber's screen. It shows once the setup that lists it is saved. */
  async addVideo(user: User, chamberId: string, path: string) {
    assertFeature(await loadEffectiveOrgControls(this.prisma, user), "queueScreen", "The queue display is locked by Super Admin or your clinic plan");
    await this.assertChamberAccess(user, chamberId);
    return { src: await keepVideo(chamberId, path) };
  }

  /** A new screen link; screens using the old one stop showing the queue. */
  async renewScreenKey(user: User, chamberId: string) {
    assertFeature(await loadEffectiveOrgControls(this.prisma, user), "queueScreen", "The queue display is locked by Super Admin or your clinic plan");
    await this.assertChamberAccess(user, chamberId);
    await this.getSetup(user, chamberId);
    const row = await this.prisma.queueSetup.update({ where: { chamberId }, data: { screenKey: newKey() } });
    this.realtime.queueChanged(chamberId);
    return this.setupOut(row);
  }

  /** The waiting-room screen is off when Super Admin, the plan, or every doctor on the chamber locks it. */
  private async assertScreenOpen(chamberId: string) {
    const controls = await loadOrgControls(this.prisma);
    if (!controls.queueScreenEnabled) {
      throw new ServiceUnavailableException("The queue display is locked by Super Admin");
    }
    const doctors = await this.prisma.userChamber.findMany({
      where: { chamberId, user: { role: Role.DOCTOR, isActive: true } },
      select: { user: true },
    });
    // A chamber with only assistants still belongs to a clinic plan.
    const staff = doctors.length
      ? doctors
      : await this.prisma.userChamber.findMany({
          where: { chamberId, user: { isActive: true } },
          select: { user: true },
        });
    if (!staff.length) return;
    for (const { user } of staff) {
      const effective = await loadEffectiveOrgControls(this.prisma, user);
      if (effective.queueScreenEnabled) return;
    }
    throw new ServiceUnavailableException("The queue display is locked by Super Admin");
  }

  private async byKey(key: string) {
    const row = await this.prisma.queueSetup.findUnique({
      where: { screenKey: key },
      include: { chamber: { select: { name: true, isActive: true } } },
    });
    if (!row || !row.chamber.isActive) throw new NotFoundException("This screen link is no longer valid");
    return row;
  }

  /** The chamber a screen link belongs to. */
  async screenChamber(key: string) {
    return (await this.byKey(key)).chamberId;
  }

  /** The chamber for a public screen request, after the display lock is checked. */
  async openScreenChamber(key: string) {
    const chamberId = await this.screenChamber(key);
    await this.assertScreenOpen(chamberId);
    return chamberId;
  }

  async screenSetup(key: string) {
    const row = await this.byKey(key);
    await this.assertScreenOpen(row.chamberId);
    const config = normalizeSetup(row.config);
    // No doctor card written yet: the chamber's doctor, from their profile.
    if (!config.doctor.name) {
      const doctor = await this.prisma.user.findFirst({
        where: { role: Role.DOCTOR, isActive: true, chambers: { some: { chamberId: row.chamberId } } },
        orderBy: { createdAt: "asc" },
        select: { fullName: true, specialty: true, bmdcNumber: true, avatarUrl: true },
      });
      if (doctor) {
        const photo = normalizeSetup({ doctor: { photo: doctor.avatarUrl } }).doctor.photo;
        config.doctor = {
          ...config.doctor,
          name: doctor.fullName,
          specialty: config.doctor.specialty || (doctor.specialty && doctor.specialty !== "general" ? doctor.specialty : ""),
          info: config.doctor.info || [doctor.bmdcNumber && `BMDC ${doctor.bmdcNumber}`, row.chamber.name].filter(Boolean).join("\n"),
          photo: config.doctor.photo || photo,
        };
      }
    }
    return { chamberName: row.chamber.name, version: row.updatedAt.toISOString(), config };
  }

  /** What the public screen may know: serials, and names as far as the setup allows. */
  async screen(key: string) {
    const setup = await this.byKey(key);
    await this.assertScreenOpen(setup.chamberId);
    const config = normalizeSetup(setup.config);
    const screen = await this.screenOf(setup, config);
    // While a screen is open, the next calls are voiced ahead of time.
    if (config.voice.on && config.voice.online && screen.next.length) {
      const { voice, lang } = config;
      const lines = [0, 1, 2].flatMap((i) => (screen.next[i] ? callLines(voice, lang, screen.next[i], screen.next[i + 1]).lines : []));
      prepareVoice(setup.chamberId, [...lines.filter((l) => l.lang === "bn"), ...lines.filter((l) => l.lang === "en")], voice);
    }
    return screen;
  }

  private async screenOf(setup: { chamberId: string; updatedAt: Date }, config: QueueSetupConfig) {
    const rows = await this.prisma.queueItem.findMany({
      where: {
        chamberId: setup.chamberId,
        visitDate: { in: todayVisitDateCandidates() },
        status: { in: ["waiting", "current"] },
        patient: { deletedAt: null },
      },
      orderBy: QUEUE_ORDER,
      select: { id: true, serial: true, status: true, callCount: true, calledAt: true, patient: { select: { name: true, nameBn: true } } },
    });
    const person = (r: (typeof rows)[number]) => ({
      serial: r.serial,
      name: publicName(r.patient.name, config.names),
      nameBn: publicName(r.patient.nameBn, config.names),
    });
    const now = rows.find((r) => r.status === "current");
    const waiting = rows.filter((r) => r.status === "waiting");
    return {
      version: setup.updatedAt.toISOString(),
      serverTime: new Date().toISOString(),
      now: now ? { ...person(now), call: `${now.id}:${now.callCount}`, calledAt: now.calledAt?.toISOString() ?? null } : null,
      next: waiting.slice(0, config.nextCount).map(person),
      waiting: waiting.length,
      pause: await this.pauseOf(setup.chamberId),
    };
  }

  // Voice

  /** What the screen reads aloud now. Only what it shows can be read, so the link cannot be used to voice other text. */
  async screenVoice(key: string, what: string, call?: string, part: Part = "all") {
    const setup = await this.byKey(key);
    await this.assertScreenOpen(setup.chamberId);
    const config = normalizeSetup(setup.config);
    const { voice, lang } = config;
    if (!voice.on) return { clips: [], play: [] };
    await this.limits.enforce(`queue-voice:${setup.chamberId}`, 60, 60_000, "Too many announcements");
    if (what === "hello") return voiceScript(textLines(lang, GREETING.en, GREETING.bn), voice, undefined, part);
    const screen = await this.screenOf(setup, config);
    if (what === "pause") {
      if (!screen.pause?.speak) return { clips: [], play: [] };
      return voiceScript(textLines(lang, screen.pause.text, screen.pause.textBn), voice, undefined, part);
    }
    if (!screen.now || (call && call !== screen.now.call)) return { clips: [], play: [] };
    return voiceScript(callLines(voice, lang, screen.now, screen.next[0]), voice, undefined, part);
  }

  /** A test call with the setup being edited, or one name on its own. */
  async testVoice(user: User, dto: { chamberId: string; config?: Record<string, unknown>; now: Spoken; next?: Spoken; nameOnly?: boolean; part?: Part }) {
    await this.assertCanChange(user, dto.chamberId);
    await this.limits.enforce(`queue-voice-test:${user.id}`, 30, 60_000, "Too many test calls");
    const raw = dto.config ?? (await this.prisma.queueSetup.findUnique({ where: { chamberId: dto.chamberId }, select: { config: true } }))?.config;
    const { voice, lang, names } = normalizeSetup(raw);
    if (dto.nameOnly) {
      const text = spokenName(dto.now, "bn");
      return voiceScript({ lines: text ? [{ lang: "bn", text }] : [], play: text ? [0] : [] }, voice);
    }
    const shown = (p: Spoken): Spoken => ({ serial: p.serial, name: publicName(p.name, names), nameBn: publicName(p.nameBn, names) });
    return voiceScript(callLines(voice, lang, shown(dto.now), dto.next && shown(dto.next)), voice, undefined, dto.part);
  }

  private async nameOf(user: User, id: string) {
    const row = await this.rowFor(user, id);
    const patient = await this.prisma.patient.findFirst({
      where: { AND: [{ id: row.patientId }, patientWhereFor(user)] },
      select: { id: true, name: true, nameBn: true },
    });
    if (!patient) throw new NotFoundException("Patient not found");
    return { row, patient };
  }

  private nameOut(p: { name: string; nameBn: string | null }) {
    return { name: p.name, nameBn: p.nameBn ?? "", suggested: spokenName({ name: p.name, nameBn: "" }, "bn") };
  }

  /** How a queued patient's name is read in Bangla. */
  /** `spell`: a respelling in English letters, for staff without a Bangla keyboard. */
  async spokenNameOf(user: User, id: string, spell?: string) {
    const out = this.nameOut((await this.nameOf(user, id)).patient);
    return spell ? { ...out, suggested: spokenName({ name: spell.slice(0, 120), nameBn: "" }, "bn") } : out;
  }

  /** Corrects the Bangla spelling of a queued patient's name. Empty goes back to the automatic one. */
  async saveSpokenName(user: User, id: string, nameBn: string) {
    const { row, patient } = await this.nameOf(user, id);
    const controls = await loadEffectiveOrgControls(this.prisma, user);
    if (!controls.patientRegisterEnabled) throw new ServiceUnavailableException("Patient updates are temporarily locked by Super Admin or your clinic plan");
    const text = nameBn.normalize("NFC").replace(/\s+/g, " ").trim();
    if (text && (!isBangla(text) || /[A-Za-z]/.test(text))) throw new BadRequestException("Write the name in Bangla letters");
    const saved = await this.prisma.patient.update({ where: { id: patient.id }, data: { nameBn: text || null }, select: { name: true, nameBn: true } });
    void this.realtime.patientChanged(patient.id);
    this.realtime.queueChanged(row.chamberId);
    return this.nameOut(saved);
  }
}
