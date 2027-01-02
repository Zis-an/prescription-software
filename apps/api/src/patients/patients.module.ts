import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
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
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from "class-validator";
import { Prisma, Role, User } from "@prisma/client";
import { asDate, clinicDay, isoDay } from "../appointments/follow-up";
import { OPEN_STATUSES, shownStatus } from "../appointments/status";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { assertChamberAccess } from "../common/clinic-scope";
import { todayVisitDateCandidates } from "../common/visit-date";
import { loadEffectiveOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";
import { RealtimeService } from "../realtime/realtime.service";
import { syncBookedSerials } from "../queue/booked-serial";
import { BIRTH_PRECISIONS, birthFields } from "./birth";
import { BirthService } from "./birth.service";
import { EXPORT_COLUMNS, EXPORT_MAX, exportRow, IDENTIFYING, type ExportColumn } from "./export";
import { finderWhere, parseFinder } from "./finder";
import { FinderController } from "./finder.controller";
import { CLINICAL_FIELDS, minePatient, ownPatients, patientSearchWhere, patientWhereFor } from "./patient-access";
import { patientNoFrom } from "./patient-number";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The most prescriptions, visits, labs or follow-ups one chart answer carries. */
const CHART_MAX = 300;

const SIGNED = ["SIGNED", "SUPERSEDED"] as const;

/** The moment a clinic (Bangladesh) day starts, for the UTC timestamps in the database. */
const dayStart = (day: string, plusDays = 0) => Prisma.sql`(${asDate(day)}::date + ${plusDays}::int - interval '6 hours')`;

/** When the doctor last saw the patient, as `s.last_seen`: signed for, or given a serial they came for. */
const lastSeen = (doctorId: string) => Prisma.sql`CROSS JOIN LATERAL (
    SELECT GREATEST(
      (SELECT max(r.signed_at) FROM prescriptions r
        WHERE r.patient_id = p.id AND r.doctor_id = ${doctorId} AND r.status IN ('SIGNED', 'SUPERSEDED')),
      /* A booked serial was made when it was booked: count a moment of the visit day. */
      (SELECT max(CASE
          WHEN q.appointment_id IS NULL OR (q.created_at + interval '6 hours')::date = q.visit_date THEN q.created_at
          WHEN (q.called_at + interval '6 hours')::date = q.visit_date THEN q.called_at
          ELSE q.visit_date - interval '6 hours' END)
        FROM queue_items q JOIN user_chambers uc ON uc.chamber_id = q.chamber_id
        WHERE q.patient_id = p.id AND uc.user_id = ${doctorId}
          AND (q.appointment_id IS NULL OR q.status IN ('current', 'done')))
    ) AS last_seen
  ) s`;

type MineQuery = { q?: string; from?: string; to?: string; f?: unknown };

/** The doctor's own patients that the Patients list is asked for: search, created days and finder. */
function mineWhere(doctorId: string, ask: MineQuery) {
  const filter = parseFinder(ask.f);
  const from = isoDay(ask.from || ask.to);
  const to = isoDay(ask.to || ask.from);
  if ((ask.from || ask.to) && (!from || !to || to < from)) throw new BadRequestException("Dates must be YYYY-MM-DD, the first one first");
  const term = (ask.q || "").trim();
  // % and _ are typed as themselves, not as wildcards.
  const no = patientNoFrom(term);
  const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  const parts = [minePatient(doctorId)];
  if (term) parts.push(Prisma.sql`(p.name ILIKE ${like} OR p.name_bn ILIKE ${like} OR p.phone ILIKE ${like} OR p.patient_no = ${no}::int)`);
  if (from && to) parts.push(Prisma.sql`p.created_at >= ${dayStart(from)} AND p.created_at < ${dayStart(to, 1)}`);
  if (filter) parts.push(finderWhere(filter, doctorId, clinicDay(new Date())));
  return { where: Prisma.join(parts, " AND "), no, from, filtered: !!(term || from || filter) };
}

const CONTACT_FIELDS = ["kinName", "kinRelation", "kinPhone", "occupation", "email", "nationalId"] as const;

class CreatePatientDto {
  @IsString() name!: string;
  @IsOptional() @IsString() nameBn?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsInt() ageYears?: number;
  /** YYYY-MM-DD: the date of birth, or one worked out from a typed age. It sets ageYears too. */
  @IsOptional() @IsString() birthDate?: string | null;
  @IsOptional() @IsIn(BIRTH_PRECISIONS) birthPrecision?: string;
  @IsOptional() @IsString() sex?: string;
  @IsOptional() @IsNumber() weightKg?: number;
  @IsOptional() @IsNumber() heightCm?: number;
  @IsOptional() @IsString() bloodGroup?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() @MaxLength(120) kinName?: string;
  @IsOptional() @IsString() @MaxLength(40) kinRelation?: string;
  @IsOptional() @IsString() @MaxLength(20) kinPhone?: string;
  @IsOptional() @IsString() @MaxLength(120) occupation?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(40) nationalId?: string;
  @IsOptional() @IsArray() chronicMeds?: string[];
  @IsOptional() @IsArray() allergies?: string[];
  @IsOptional() @IsArray() conditions?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(120, { each: true }) referredBy?: string[];
  /** Chamber used for intake: the patient's home chamber, and resolves ownerDoctorId for assistant creates. */
  @IsOptional() @IsString() chamberId?: string;
}

class UpdatePatientDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() nameBn?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsInt() ageYears?: number;
  /** YYYY-MM-DD: the date of birth, or one worked out from a typed age. It sets ageYears too. */
  @IsOptional() @IsString() birthDate?: string | null;
  @IsOptional() @IsIn(BIRTH_PRECISIONS) birthPrecision?: string;
  @IsOptional() @IsString() sex?: string;
  @IsOptional() @IsNumber() weightKg?: number;
  @IsOptional() @IsNumber() heightCm?: number;
  @IsOptional() @IsString() bloodGroup?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() @MaxLength(120) kinName?: string;
  @IsOptional() @IsString() @MaxLength(40) kinRelation?: string;
  @IsOptional() @IsString() @MaxLength(20) kinPhone?: string;
  @IsOptional() @IsString() @MaxLength(120) occupation?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(40) nationalId?: string;
  @IsOptional() @IsArray() chronicMeds?: string[];
  @IsOptional() @IsArray() allergies?: string[];
  @IsOptional() @IsArray() conditions?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(120, { each: true }) referredBy?: string[];
  /** Move the patient to another chamber; null clears it. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() chamberId?: string | null;
}

class ExportDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(EXPORT_COLUMNS.length) @IsIn(EXPORT_COLUMNS, { each: true }) columns!: ExportColumn[];
  @IsOptional() @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  @IsOptional() @IsObject() f?: Record<string, unknown>;
}

@Controller("patients")
@UseGuards(JwtAuthGuard, RolesGuard)
class PatientsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  @Get()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  async search(
    @Req() req: { user: User },
    @Query("q") q?: string,
    @Query("take") take?: string,
    @Query("page") page?: string
  ) {
    const no = patientNoFrom(q);
    const text: Prisma.PatientWhereInput = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q, mode: "insensitive" as const } },
            ...(no ? [{ patientNo: no }] : []),
          ],
        }
      : {};
    const visible = patientSearchWhere(req.user);
    const where: Prisma.PatientWhereInput = Object.keys(visible).length ? { AND: [text, visible] } : text;
    const clinical = req.user.role !== Role.ASSISTANT;
    const takeN = Math.min(100, Math.max(1, Number(take) || 25));
    const pageN = Math.max(1, Number(page) || 1);
    const skip = (pageN - 1) * takeN;
    const select = clinical
      ? {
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
          referredBy: true,
          chamberId: true,
          updatedAt: true,
        }
      : {
          id: true,
          patientNo: true,
          name: true,
          nameBn: true,
          phone: true,
          ageYears: true,
          birthDate: true,
          birthPrecision: true,
          sex: true,
          address: true,
          referredBy: true,
          chamberId: true,
          updatedAt: true,
        };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.patient.count({ where }),
      this.prisma.patient.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        take: takeN,
        skip,
        select,
      }),
    ]);

    return {
      items,
      total,
      page: pageN,
      take: takeN,
      pageCount: Math.max(1, Math.ceil(total / takeN)),
    };
  }

  /** The patient whose barcode was scanned ("P000123"), as the list shows them. */
  @Get("by-code/:code")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  async byCode(@Req() req: { user: User }, @Param("code") code: string) {
    const no = patientNoFrom(code);
    const patient = no
      ? await this.prisma.patient.findFirst({
          where: { AND: [{ patientNo: no }, patientWhereFor(req.user)] },
          omit: req.user.role === Role.ASSISTANT ? CLINICAL_FIELDS : {},
        })
      : null;
    // The same answer whether the patient is another clinic's or does not exist.
    if (!patient) throw new NotFoundException("No patient of yours has this barcode");
    return patient;
  }

  /** Referrers already written on patients this caller can see, most used first, for suggestions. */
  @Get("referrers")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  async referrers(@Req() req: { user: User }) {
    const rows = await this.prisma.patient.findMany({
      where: { AND: [patientWhereFor(req.user), { referredBy: { isEmpty: false } }] },
      orderBy: { updatedAt: "desc" },
      take: 2000,
      select: { referredBy: true },
    });
    const count = new Map<string, { name: string; n: number }>();
    for (const r of rows) {
      for (const name of r.referredBy) {
        const k = name.toLowerCase();
        const was = count.get(k);
        count.set(k, { name: was?.name ?? name, n: (was?.n ?? 0) + 1 });
      }
    }
    return [...count.values()].sort((a, b) => b.n - a.n).slice(0, 200).map((c) => c.name);
  }

  /**
   * The doctor's own patients, last seen first, each with their last
   * prescription, how many they have, and the next booked follow-up. With
   * `from` and `to`, only those created on these clinic days, newest first.
   * `f` is a Patient finder filter as JSON (finder.ts).
   */
  @Get("mine")
  @Roles(Role.DOCTOR)
  async mine(
    @Req() req: { user: User },
    @Query("q") q?: string,
    @Query("take") take?: string,
    @Query("page") page?: string,
    @Query("from") fromRaw?: string,
    @Query("to") toRaw?: string,
    @Query("f") finder?: string
  ) {
    const doctorId = req.user.id;
    const { where, no, from } = mineWhere(doctorId, { q, from: fromRaw, to: toRaw, f: finder });
    const takeN = Math.min(100, Math.max(1, Math.trunc(Number(take)) || 25));
    const pageN = Math.max(1, Math.trunc(Number(page)) || 1);
    const newest = from ? Prisma.sql`p.created_at DESC,` : Prisma.empty;

    const [counted, seen] = await this.prisma.$transaction([
      this.prisma.$queryRaw<Array<{ n: number }>>`SELECT count(*)::int AS n FROM patients p WHERE ${where}`,
      this.prisma.$queryRaw<Array<{ id: string; last_seen: Date | null }>>`
        SELECT p.id, s.last_seen
        FROM patients p
        ${lastSeen(doctorId)}
        WHERE ${where}
        ORDER BY (p.patient_no = ${no}::int) IS TRUE DESC, ${newest} COALESCE(s.last_seen, p.created_at) DESC, p.id
        LIMIT ${takeN} OFFSET ${(pageN - 1) * takeN}`,
    ]);

    const rows = await this.prisma.patient.findMany({
      where: { id: { in: seen.map((r) => r.id) } },
      include: {
        prescriptions: {
          where: { doctorId, status: { in: [...SIGNED] } },
          orderBy: { signedAt: "desc" },
          take: 1,
          select: { diagnosis: true },
        },
        appointments: {
          where: { doctorId, status: { in: OPEN_STATUSES }, date: { gte: asDate(clinicDay(new Date())) } },
          orderBy: { date: "asc" },
          take: 1,
          select: { date: true },
        },
        _count: { select: { prescriptions: { where: { doctorId, status: { in: [...SIGNED] } } } } },
      },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const total = counted[0]?.n ?? 0;
    return {
      items: seen.flatMap((s) => {
        const row = byId.get(s.id);
        if (!row) return [];
        const { prescriptions, appointments, _count, ...patient } = row;
        return [
          {
            ...patient,
            lastSeenAt: s.last_seen,
            lastDiagnosis: prescriptions[0]?.diagnosis ?? null,
            prescriptionCount: _count.prescriptions,
            nextFollowUp: appointments[0]?.date.toISOString().slice(0, 10) ?? null,
          },
        ];
      }),
      total,
      page: pageN,
      take: takeN,
      pageCount: Math.max(1, Math.ceil(total / takeN)),
    };
  }

  /** The Patients list as rows for a file: only the columns asked for leave the server, and each export is logged. */
  @Post("export")
  @Roles(Role.DOCTOR)
  async export(@Req() req: { user: User }, @Body() dto: ExportDto) {
    const doctorId = req.user.id;
    const { where, filtered } = mineWhere(doctorId, dto);
    const seen = await this.prisma.$queryRaw<Array<{ id: string; last_seen: Date | null }>>`
      SELECT p.id, s.last_seen FROM patients p ${lastSeen(doctorId)}
      WHERE ${where} ORDER BY COALESCE(s.last_seen, p.created_at) DESC, p.id LIMIT ${EXPORT_MAX + 1}`;
    if (seen.length > EXPORT_MAX) throw new BadRequestException(`One file holds up to ${EXPORT_MAX} patients. Narrow the list first, for example by created date.`);
    const patients = await this.prisma.patient.findMany({
      where: { id: { in: seen.map((s) => s.id) } },
      include: {
        chamber: { select: { name: true } },
        prescriptions: {
          where: { doctorId, status: { in: [...SIGNED] } },
          orderBy: { signedAt: "desc" },
          take: 1,
          select: { diagnosis: true, chiefComplaint: true, lines: { orderBy: { sortOrder: "asc" }, select: { brand: true, strength: true } } },
        },
        _count: { select: { prescriptions: { where: { doctorId, status: "SIGNED" } } } },
      },
    });
    const byId = new Map(patients.map((p) => [p.id, p]));
    const today = clinicDay(new Date());
    const columns = EXPORT_COLUMNS.filter((c) => dto.columns.includes(c));
    const rows = seen.flatMap((s) => {
      const p = byId.get(s.id);
      return p ? [exportRow(columns, p, s.last_seen, today)] : [];
    });
    await this.prisma.auditLog.create({
      data: { actorId: doctorId, action: "patient.export", entityType: "Patient", meta: { columns, count: rows.length, filtered, identifying: columns.some((c) => IDENTIFYING.includes(c)) } },
    });
    return { columns, rows };
  }

  /**
   * Everything on one of the doctor's own patients: the record as stored, all
   * prescriptions (other doctors' too, with their names), and the serials,
   * lab results and follow-ups this doctor may see.
   */
  @Get(":id/chart")
  @Roles(Role.DOCTOR)
  async chart(@Req() req: { user: User }, @Param("id") id: string) {
    const doctorId = req.user.id;
    if (!UUID.test(id)) throw new NotFoundException("Patient not found");
    const own = await this.prisma.patient.findFirst({
      where: { AND: [{ id }, patientWhereFor(req.user)] },
      select: { id: true },
    });
    // The same answer whether the patient is another doctor's or does not exist.
    if (!own) throw new NotFoundException("Patient not found");

    const [patient, prescriptions, visits, labs, followUps] = await Promise.all([
      this.prisma.patient.findUniqueOrThrow({ where: { id }, omit: { nationalId: false } }),
      this.prisma.prescription.findMany({
        where: { patientId: id, status: { in: [...SIGNED] } },
        orderBy: { signedAt: "desc" },
        take: CHART_MAX,
        include: {
          lines: { orderBy: { sortOrder: "asc" } },
          doctor: { select: { id: true, fullName: true } },
          chamber: { select: { id: true, name: true } },
        },
      }),
      this.prisma.queueItem.findMany({
        // A booked serial is a visit once the patient has been in.
        where: { patientId: id, chamber: { users: { some: { userId: doctorId } } }, OR: [{ appointmentId: null }, { status: { in: ["current", "done"] } }] },
        orderBy: { createdAt: "desc" },
        take: CHART_MAX,
        include: { chamber: { select: { id: true, name: true } } },
      }),
      this.prisma.labObservation.findMany({ where: { patientId: id }, orderBy: { observedAt: "desc" }, take: CHART_MAX }),
      this.prisma.appointment.findMany({
        where: { patientId: id, doctorId },
        orderBy: { date: "desc" },
        take: CHART_MAX,
        include: { chamber: { select: { id: true, name: true } } },
      }),
    ]);

    return {
      patient,
      prescriptions: prescriptions.map((rx) => {
        if (rx.doctorId === doctorId) return rx;
        const { shareToken: _share, verifyCode: _verify, ...rest } = rx;
        return rest;
      }),
      visits: visits.map((v) => ({ ...v, visitDate: v.visitDate.toISOString().slice(0, 10) })),
      labs,
      followUps: followUps.map((a) => ({
        id: a.id,
        date: a.date.toISOString().slice(0, 10),
        fromDay: a.fromDay?.toISOString().slice(0, 10) ?? null,
        status: shownStatus(a.status, a.date.toISOString().slice(0, 10), clinicDay(new Date())),
        chamber: a.chamber,
        prescriptionId: a.prescriptionId,
        createdAt: a.createdAt,
      })),
    };
  }

  @Get(":id")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async get(@Req() req: { user: User }, @Param("id") id: string) {
    // Demo localStorage ids like "P-10088" are not Postgres UUIDs — reject cleanly.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new NotFoundException("Patient not found");
    }
    const visible = patientWhereFor(req.user);
    const patient = await this.prisma.patient.findFirst({
      where: Object.keys(visible).length ? { AND: [{ id }, visible] } : { id },
    });
    if (!patient) throw new NotFoundException("Patient not found");

    // Chip strip: stored chronicMeds first, then unique brands from recent signed Rx.
    // A doctor only sees brands they themselves prescribed.
    const recentRx = await this.prisma.prescription.findMany({
      where: {
        patientId: id,
        status: { in: ["SIGNED", "SUPERSEDED"] },
        ...(req.user.role === Role.DOCTOR ? { doctorId: req.user.id } : {}),
      },
      orderBy: { signedAt: "desc" },
      take: 5,
      include: { lines: { orderBy: { sortOrder: "asc" }, select: { brand: true, dose: true, frequency: true } } },
    });
    const chronicMeds: string[] = [...(patient.chronicMeds || [])];
    const seen = new Set(chronicMeds.map((m) => m.split("·")[0].trim().toLowerCase()));
    for (const rx of recentRx) {
      for (const line of rx.lines) {
        const label = [line.brand, line.dose, line.frequency].filter(Boolean).join(" · ");
        const key = line.brand.toLowerCase();
        if (!label || seen.has(key)) continue;
        seen.add(key);
        chronicMeds.push(label);
        if (chronicMeds.length >= 12) break;
      }
      if (chronicMeds.length >= 12) break;
    }

    return { ...patient, chronicMeds };
  }

  @Post()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  async create(@Req() req: { user: User }, @Body() dto: CreatePatientDto) {
    const controls = await loadEffectiveOrgControls(this.prisma, req.user);
    if (!controls.patientRegisterEnabled) {
      throw new ServiceUnavailableException(
        "Patient registration is temporarily locked by Super Admin or your clinic plan"
      );
    }
    const { chamberId, ...fields } = dto;
    const assistant = req.user.role === Role.ASSISTANT;
    if (assistant && (fields.allergies?.length || fields.conditions?.length || fields.chronicMeds?.length)) {
      throw new ForbiddenException("Assistants cannot edit clinical chart fields");
    }
    if (chamberId) await assertChamberAccess(this.prisma, req.user, chamberId);
    let ownerDoctorId: string | undefined =
      req.user.role === Role.DOCTOR ? req.user.id : undefined;
    if (!ownerDoctorId && chamberId) {
      const link = await this.prisma.userChamber.findFirst({
        where: { chamberId, user: { role: Role.DOCTOR, isActive: true } },
        select: { userId: true },
        orderBy: { userId: "asc" },
      });
      ownerDoctorId = link?.userId;
    }
    if (!ownerDoctorId && req.user.role === Role.ADMIN && req.user.clinicId) {
      const doctor = await this.prisma.user.findFirst({
        where: { clinicId: req.user.clinicId, role: Role.DOCTOR, isActive: true },
        select: { id: true },
        orderBy: { id: "asc" },
      });
      ownerDoctorId = doctor?.id;
    }
    if (!ownerDoctorId && req.user.role === Role.ASSISTANT) {
      const mine = await this.prisma.userChamber.findMany({
        where: { userId: req.user.id },
        select: { chamberId: true },
      });
      const chamberIds = mine.map((m) => m.chamberId);
      if (chamberIds.length) {
        const link = await this.prisma.userChamber.findFirst({
          where: {
            chamberId: { in: chamberIds },
            user: { role: Role.DOCTOR, isActive: true },
          },
          select: { userId: true },
        });
        ownerDoctorId = link?.userId;
      }
    }
    const patient = await this.prisma.patient.create({
      data: {
        ...fields,
        ...birthFields(fields),
        referredBy: tidyList(fields.referredBy),
        chamberId: chamberId || null,
        ownerDoctorId,
      },
      omit: assistant ? CLINICAL_FIELDS : {},
    });
    void this.realtime.patientChanged(patient.id, true);
    return patient;
  }

  @Patch(":id")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  async update(
    @Req() req: { user: User },
    @Param("id") id: string,
    @Body() dto: UpdatePatientDto
  ) {
    const controls = await loadEffectiveOrgControls(this.prisma, req.user);
    if (!controls.patientRegisterEnabled) {
      throw new ServiceUnavailableException(
        "Patient updates are temporarily locked by Super Admin or your clinic plan"
      );
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new NotFoundException("Patient not found");
    }
    const visible = patientWhereFor(req.user);
    const existing = await this.prisma.patient.findFirst({
      where: Object.keys(visible).length ? { AND: [{ id }, visible] } : { id },
    });
    if (!existing) throw new NotFoundException("Patient not found");
    if (dto.chamberId) await assertChamberAccess(this.prisma, req.user, dto.chamberId);

    const clinicalOk =
      req.user.role === Role.DOCTOR ||
      req.user.role === Role.ADMIN ||
      req.user.role === Role.SUPER_ADMIN;
    if (
      !clinicalOk &&
      (dto.allergies !== undefined ||
        dto.conditions !== undefined ||
        dto.chronicMeds !== undefined)
    ) {
      throw new ForbiddenException("Assistants cannot edit clinical chart fields");
    }

    const patient = await this.prisma.patient.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.nameBn !== undefined ? { nameBn: dto.nameBn } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...birthFields(dto, existing),
        ...(dto.sex !== undefined ? { sex: dto.sex } : {}),
        ...(dto.weightKg !== undefined ? { weightKg: dto.weightKg } : {}),
        ...(dto.heightCm !== undefined ? { heightCm: dto.heightCm } : {}),
        ...(dto.bloodGroup !== undefined ? { bloodGroup: dto.bloodGroup } : {}),
        ...(dto.address !== undefined ? { address: dto.address } : {}),
        // An emptied box clears the detail.
        ...Object.fromEntries(CONTACT_FIELDS.filter((k) => dto[k] !== undefined).map((k) => [k, dto[k]?.trim() || null])),
        ...(clinicalOk && dto.chronicMeds !== undefined ? { chronicMeds: dto.chronicMeds } : {}),
        ...(clinicalOk && dto.allergies !== undefined ? { allergies: dto.allergies } : {}),
        ...(clinicalOk && dto.conditions !== undefined ? { conditions: dto.conditions } : {}),
        ...(dto.referredBy !== undefined ? { referredBy: tidyList(dto.referredBy) } : {}),
        ...(dto.chamberId !== undefined ? { chamberId: dto.chamberId } : {}),
      },
      omit: clinicalOk ? {} : CLINICAL_FIELDS,
    });
    void this.realtime.patientChanged(patient.id);
    return patient;
  }

  /**
   * Hides the patient everywhere, for every doctor who shares them. Their
   * prescriptions, payments, files and certificates stay as they are; open
   * bookings are cancelled, since nobody can be expected for them.
   */
  @Delete(":id")
  @Roles(Role.DOCTOR)
  async remove(@Req() req: { user: User }, @Param("id") id: string) {
    const controls = await loadEffectiveOrgControls(this.prisma, req.user);
    if (!controls.patientRegisterEnabled) {
      throw new ServiceUnavailableException("Patient updates are temporarily locked by Super Admin or your clinic plan");
    }
    if (!UUID.test(id)) throw new NotFoundException("Patient not found");
    await this.prisma.$transaction(async (tx) => {
      // Only their own: a patient who is just in the shared queue today is another doctor's to delete.
      const patient = await tx.patient.findFirst({ where: { id, deletedAt: null, OR: ownPatients(req.user.id) }, select: { name: true } });
      if (!patient) throw new NotFoundException("Patient not found");
      const queued = await tx.queueItem.findFirst({
        // A booking's own waiting serial goes with the booking, below.
        where: { patientId: id, visitDate: { in: todayVisitDateCandidates() }, OR: [{ status: "current" }, { status: "waiting", appointmentId: null }] },
        select: { serial: true },
      });
      if (queued) throw new ConflictException(`${patient.name} is in today's queue (serial ${queued.serial}). Finish or skip that visit first.`);
      await tx.appointment.updateMany({
        where: { patientId: id, status: { in: OPEN_STATUSES }, date: { gte: asDate(clinicDay(new Date())) } },
        data: { status: "cancelled" },
      });
      await tx.patient.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.rxDraft.deleteMany({ where: { patientId: id } });
    });
    await syncBookedSerials(this.prisma, { patientId: id }).catch((e) => console.error("booked serial failed", id, e));
    void this.realtime.patientChanged(id);
    return { ok: true };
  }
}

/** Trimmed names, without blanks or repeats (case ignored). */
function tidyList(list: string[] | undefined): string[] {
  const seen = new Set<string>();
  return (list ?? [])
    .map((x) => x.trim().replace(/\s+/g, " "))
    .filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
}

@Module({ controllers: [PatientsController, FinderController], providers: [BirthService] })
export class PatientsModule {}
