/**
 * Dental work and dues: what is planned and done on which teeth, its price, and
 * the payments for it in parts. For the doctor's own patients, each doctor their own.
 */

import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { Prisma, Role, VisitFeeReceiptStatus, type User } from "@prisma/client";
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { assertChamberAccess } from "../common/clinic-scope";
import { assertFeature } from "../org/feature-locks";
import { loadEffectiveOrgControls } from "../org/org.module";
import { patientWhereFor } from "../patients/patient-access";
import { PrismaService } from "../prisma/prisma.service";
import { asDate, freeNumber, isoDay, isoFromDate, todayIso } from "../visit-fees/visit-fees-math";
import { cleanTeeth, MAX_TAKA, PAYMENT_KINDS, PAYMENT_METHODS, receiptNo, summary, TREATMENT_STATUSES, type TreatmentStatus } from "./treatments-math";

class UpdateWorkDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(160) name?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(52) @IsString({ each: true }) teeth?: string[];
  @IsOptional() @IsInt() @Min(0) @Max(MAX_TAKA) priceBdt?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAX_TAKA) discountBdt?: number;
  @IsOptional() @IsIn(TREATMENT_STATUSES) status?: TreatmentStatus;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
class CreateWorkDto extends UpdateWorkDto {
  /** Made by the app, so sending the same one twice adds it once. */
  @IsUUID() id!: string;
  @IsString() @IsNotEmpty() @MaxLength(160) declare name: string;
}
class PayDto {
  /** Made by the app, so a second click or a retry does not take the money twice. */
  @IsUUID() id!: string;
  @IsIn(PAYMENT_KINDS) kind!: (typeof PAYMENT_KINDS)[number];
  @IsInt() @Min(1) @Max(MAX_TAKA) amountBdt!: number;
  @IsIn(PAYMENT_METHODS) method!: (typeof PAYMENT_METHODS)[number];
  @IsOptional() @IsString() paidOn?: string;
  @IsOptional() @IsUUID() chamberId?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}
class VoidDto {
  @IsString() @IsNotEmpty() @MaxLength(300) reason!: string;
}

type Authed = { user: User };
type Db = PrismaService | Prisma.TransactionClient;

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR)
class TreatmentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("patients/:patientId/treatments")
  async list(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string) {
    await this.assertPatient(req.user, patientId);
    return this.view(this.prisma, req.user.id, patientId);
  }

  /** What this doctor has charged before, latest first, to fill in the price. */
  @Get("treatments/usual")
  async usual(@Req() req: Authed) {
    return this.prisma.$queryRaw<Array<{ name: string; priceBdt: number; teeth: number }>>`
      SELECT name, price_bdt AS "priceBdt", teeth FROM (
        SELECT DISTINCT ON (lower(name)) name, price_bdt, cardinality(teeth) AS teeth, created_at
        FROM patient_treatments WHERE doctor_id = ${req.user.id} AND status <> 'cancelled'
        ORDER BY lower(name), created_at DESC
      ) t ORDER BY created_at DESC LIMIT 100`;
  }

  @Post("patients/:patientId/treatments")
  async add(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string, @Body() dto: CreateWorkDto) {
    await this.assertOpen(req.user);
    await this.assertPatient(req.user, patientId);
    // The optional `name` of UpdateWorkDto still applies to this DTO.
    if (!dto.name?.trim()) throw new BadRequestException("Write the name of the work");
    const doctorId = req.user.id;
    const status = dto.status ?? "planned";
    const data = { ...this.fields(dto), name: dto.name.trim(), status, doneOn: status === "done" ? asDate(todayIso()) : null };
    this.assertMoney(data.priceBdt ?? 0, data.discountBdt ?? 0);
    const { count } = await this.prisma.patientTreatment.createMany({ data: { id: dto.id, doctorId, patientId, ...data }, skipDuplicates: true });
    if (count) await this.log(doctorId, "treatment.add", dto.id, { patientId, status, priceBdt: data.priceBdt ?? 0, discountBdt: data.discountBdt ?? 0 });
    return this.view(this.prisma, doctorId, patientId);
  }

  @Patch("treatments/:id")
  async change(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateWorkDto) {
    await this.assertOpen(req.user);
    const was = await this.ownWork(req.user, id);
    const data = this.fields(dto);
    this.assertMoney(data.priceBdt ?? was.priceBdt, data.discountBdt ?? was.discountBdt);
    const doneOn = !dto.status || dto.status === was.status ? undefined : dto.status === "done" ? asDate(todayIso()) : null;
    const now = await this.prisma.patientTreatment.update({ where: { id }, data: { ...data, status: dto.status, doneOn } });
    // Money and status are what a patient may question later.
    const pick = (t: typeof was) => ({ status: t.status, priceBdt: t.priceBdt, discountBdt: t.discountBdt });
    if (JSON.stringify(pick(was)) !== JSON.stringify(pick(now))) await this.log(req.user.id, "treatment.change", id, { patientId: was.patientId, from: pick(was), to: pick(now) });
    return this.view(this.prisma, req.user.id, was.patientId);
  }

  /** Only what was planned and never begun; other work is cancelled, so it stays on record. */
  @Delete("treatments/:id")
  async remove(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string) {
    await this.assertOpen(req.user);
    const was = await this.ownWork(req.user, id);
    const { count } = await this.prisma.patientTreatment.deleteMany({ where: { id, status: "planned" } });
    if (!count) throw new ConflictException("Work that was started or done cannot be deleted. Cancel it instead.");
    await this.log(req.user.id, "treatment.delete", id, { patientId: was.patientId, name: was.name, priceBdt: was.priceBdt, discountBdt: was.discountBdt });
    return this.view(this.prisma, req.user.id, was.patientId);
  }

  @Post("patients/:patientId/treatment-payments")
  async pay(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string, @Body() dto: PayDto) {
    await this.assertOpen(req.user, true);
    await this.assertPatient(req.user, patientId);
    if (dto.chamberId) await assertChamberAccess(this.prisma, req.user, dto.chamberId);
    const today = todayIso();
    const paidOn = dto.paidOn ? isoDay(dto.paidOn) : today;
    if (!paidOn || paidOn > today) throw new BadRequestException("The payment date must be today or earlier");
    const doctorId = req.user.id;
    const made = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, doctorId);
      if (await tx.treatmentPayment.findFirst({ where: { id: dto.id } })) return false;
      const { paidBdt, balanceBdt } = await this.sums(tx, doctorId, patientId);
      if (dto.kind === "refund" && dto.amountBdt > paidBdt) throw new BadRequestException(`Only ${paidBdt} Tk was paid, so no more than that can be given back`);
      // Payments are never deleted, so under the lock their count is the last number used.
      const seq = (await tx.treatmentPayment.count({ where: { doctorId } })) + 1;
      const number = await freeNumber(
        (length) => receiptNo(seq, today, doctorId, length),
        (no) => tx.treatmentPayment.findUnique({ where: { receiptNo: no }, select: { id: true } }),
      );
      await tx.treatmentPayment.create({
        data: {
          id: dto.id,
          receiptNo: number,
          doctorId,
          patientId,
          chamberId: dto.chamberId ?? null,
          kind: dto.kind,
          amountBdt: dto.amountBdt,
          method: dto.method,
          note: dto.note?.trim() || null,
          paidOn: asDate(paidOn),
          balanceBdt: balanceBdt + (dto.kind === "refund" ? dto.amountBdt : -dto.amountBdt),
          collectedById: doctorId,
        },
      });
      return true;
    });
    if (made) await this.log(doctorId, `treatment.${dto.kind}`, dto.id, { patientId, amountBdt: dto.amountBdt, method: dto.method });
    return this.view(this.prisma, doctorId, patientId);
  }

  @Post("treatment-payments/:id/void")
  async voidPayment(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string, @Body() dto: VoidDto) {
    await this.assertOpen(req.user, true);
    const doctorId = req.user.id;
    const { patientId, changed } = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, doctorId);
      const row = await tx.treatmentPayment.findFirst({ where: { id, doctorId } });
      if (!row) throw new NotFoundException("Payment not found");
      if (row.status === VisitFeeReceiptStatus.VOID) return { patientId: row.patientId, changed: false };
      const { paidBdt } = await this.sums(tx, doctorId, row.patientId);
      if (row.kind === "payment" && paidBdt < row.amountBdt) throw new BadRequestException("Part of this money was given back. Void that refund first.");
      await tx.treatmentPayment.update({ where: { id }, data: { status: VisitFeeReceiptStatus.VOID, voidReason: dto.reason.trim() } });
      return { patientId: row.patientId, changed: true };
    });
    if (changed) await this.log(doctorId, "treatment.void", id, { patientId, reason: dto.reason.trim() });
    return this.view(this.prisma, doctorId, patientId);
  }

  private fields(dto: UpdateWorkDto) {
    return {
      name: dto.name?.trim() || undefined,
      teeth: dto.teeth && cleanTeeth(dto.teeth),
      priceBdt: dto.priceBdt,
      discountBdt: dto.discountBdt,
      note: dto.note === undefined ? undefined : dto.note.trim() || null,
    };
  }

  private assertMoney(price: number, discount: number) {
    if (discount > price) throw new BadRequestException("The discount is more than the price");
  }

  /** One money change at a time for a doctor: receipt numbers and refunds are counted from what is stored. */
  private lock(tx: Prisma.TransactionClient, doctorId: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`dental:${doctorId}`}, 0))`;
  }

  private async sums(db: Db, doctorId: string, patientId: string) {
    const where = { doctorId, patientId };
    return summary(await db.patientTreatment.findMany({ where }), await db.treatmentPayment.findMany({ where }));
  }

  private async view(db: Db, doctorId: string, patientId: string) {
    const where = { doctorId, patientId };
    const [work, payments] = await Promise.all([
      db.patientTreatment.findMany({ where, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
      db.treatmentPayment.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: { chamber: { select: { name: true, address: true, phone: true } }, collectedBy: { select: { fullName: true } } },
      }),
    ]);
    return {
      work: work.map((w) => ({ ...w, doneOn: w.doneOn && isoFromDate(w.doneOn) })),
      payments: payments.map((p) => ({ ...p, paidOn: isoFromDate(p.paidOn) })),
      summary: summary(work, payments),
    };
  }

  private async assertOpen(user: User, money = false) {
    const controls = await loadEffectiveOrgControls(this.prisma, user);
    assertFeature(controls, "dentalChart", "Dental work is locked by Super Admin or your clinic plan");
    if (money) assertFeature(controls, "visitFees", "Payments are locked by Super Admin or your clinic plan");
  }

  private async assertPatient(user: User, id: string) {
    const p = await this.prisma.patient.findFirst({ where: { AND: [{ id }, patientWhereFor(user)] }, select: { id: true } });
    if (!p) throw new NotFoundException("Patient not found");
  }

  private async ownWork(user: User, id: string) {
    const w = await this.prisma.patientTreatment.findFirst({ where: { id, doctorId: user.id } });
    if (!w) throw new NotFoundException("Dental work not found");
    return w;
  }

  private log(actorId: string, action: string, entityId: string, meta: Prisma.InputJsonObject) {
    return this.prisma.auditLog.create({ data: { actorId, action, entityType: action === "treatment.payment" || action === "treatment.refund" || action === "treatment.void" ? "TreatmentPayment" : "PatientTreatment", entityId, meta } });
  }
}

@Module({ controllers: [TreatmentsController] })
export class TreatmentsModule {}
