import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { Role, User } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { todayVisitDate } from "../common/visit-date";
import { PrismaService } from "../prisma/prisma.service";

const PAY_METHODS = ["cash", "bkash", "nagad", "card", "other"] as const;

class CreateReceiptDto {
  @IsUUID() chamberId!: string;
  @IsOptional() @IsUUID() patientId?: string;
  @IsOptional() @IsUUID() doctorId?: string;
  @IsOptional() @IsUUID() queueItemId?: string;
  @Type(() => Number) @IsInt() @Min(0) grossBdt!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) discountBdt?: number;
  @IsOptional() @IsIn([...PAY_METHODS]) method?: string;
  @IsOptional() @IsString() @MaxLength(240) note?: string;
}

class PatchShareDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(100) revenueSharePercent!: number;
}

@Controller("cash")
@UseGuards(JwtAuthGuard, RolesGuard)
class CashController {
  constructor(private readonly prisma: PrismaService) {}

  private async assertChamberAccess(user: User, chamberId: string) {
    if (user.role === Role.SUPER_ADMIN || user.role === Role.ADMIN) return;
    const link = await this.prisma.userChamber.findUnique({
      where: { userId_chamberId: { userId: user.id, chamberId } },
    });
    if (!link) throw new ForbiddenException("You are not assigned to this chamber");
  }

  private async nextReceiptNo(visitDate: Date): Promise<string> {
    const y = visitDate.getFullYear();
    const m = String(visitDate.getMonth() + 1).padStart(2, "0");
    const d = String(visitDate.getDate()).padStart(2, "0");
    const dayKey = `${y}${m}${d}`;
    const prefix = `R-${dayKey}-`;
    const last = await this.prisma.clinicReceipt.findFirst({
      where: { receiptNo: { startsWith: prefix } },
      orderBy: { receiptNo: "desc" },
      select: { receiptNo: true },
    });
    let seq = 1;
    if (last?.receiptNo) {
      const n = Number(last.receiptNo.slice(prefix.length));
      if (Number.isFinite(n)) seq = n + 1;
    }
    return `${prefix}${String(seq).padStart(4, "0")}`;
  }

  @Post("receipts")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.ASSISTANT, Role.DOCTOR)
  async createReceipt(@Req() req: { user: User }, @Body() dto: CreateReceiptDto) {
    await this.assertChamberAccess(req.user, dto.chamberId);
    const gross = Math.max(0, Math.floor(Number(dto.grossBdt) || 0));
    const discount = Math.min(gross, Math.max(0, Math.floor(Number(dto.discountBdt) || 0)));
    const net = gross - discount;
    const method = (PAY_METHODS as readonly string[]).includes(String(dto.method || ""))
      ? String(dto.method)
      : "cash";

    let patientId = dto.patientId || null;
    let doctorId = dto.doctorId || null;
    let queueItemId = dto.queueItemId || null;
    let visitDate = todayVisitDate();

    if (queueItemId) {
      const q = await this.prisma.queueItem.findUnique({
        where: { id: queueItemId },
        include: {
          chamber: { include: { users: { include: { user: true } } } },
        },
      });
      if (!q || q.chamberId !== dto.chamberId) {
        throw new BadRequestException("queueItemId does not match chamber");
      }
      patientId = patientId || q.patientId;
      visitDate = q.visitDate;
      if (!doctorId) {
        const doc = q.chamber.users.find((u) => u.user.role === Role.DOCTOR && u.user.isActive);
        doctorId = doc?.userId || null;
      }
      const existing = await this.prisma.clinicReceipt.findFirst({
        where: { queueItemId },
      });
      if (existing) {
        throw new BadRequestException(
          `This queue visit already has receipt ${existing.receiptNo}`
        );
      }
      if (gross === 0 && q.feeBdt != null && q.feeBdt > 0) {
        const g = q.feeBdt;
        const d = Math.min(g, discount);
        return this.persistReceipt(req.user, {
          chamberId: dto.chamberId,
          patientId,
          doctorId,
          queueItemId,
          gross: g,
          discount: d,
          net: g - d,
          method,
          note: dto.note?.trim() || null,
          visitDate,
        });
      }
    }

    if (doctorId) {
      const doc = await this.prisma.user.findUnique({ where: { id: doctorId } });
      if (!doc || doc.role !== Role.DOCTOR) {
        throw new BadRequestException("doctorId must be a DOCTOR user");
      }
    }

    return this.persistReceipt(req.user, {
      chamberId: dto.chamberId,
      patientId,
      doctorId,
      queueItemId,
      gross,
      discount,
      net,
      method,
      note: dto.note?.trim() || null,
      visitDate,
    });
  }

  private async persistReceipt(
    actor: User,
    input: {
      chamberId: string;
      patientId: string | null;
      doctorId: string | null;
      queueItemId: string | null;
      gross: number;
      discount: number;
      net: number;
      method: string;
      note: string | null;
      visitDate: Date;
    }
  ) {
    const receiptNo = await this.nextReceiptNo(input.visitDate);
    const row = await this.prisma.clinicReceipt.create({
      data: {
        receiptNo,
        chamberId: input.chamberId,
        patientId: input.patientId,
        doctorId: input.doctorId,
        queueItemId: input.queueItemId,
        grossBdt: input.gross,
        discountBdt: input.discount,
        netBdt: input.net,
        method: input.method,
        note: input.note,
        collectedById: actor.id,
        visitDate: input.visitDate,
      },
      include: {
        patient: { select: { id: true, name: true, phone: true } },
        doctor: { select: { id: true, fullName: true, revenueSharePercent: true } },
        collectedBy: { select: { id: true, fullName: true } },
        chamber: { select: { id: true, name: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: "cash.receipt.create",
        entityType: "ClinicReceipt",
        entityId: row.id,
        meta: {
          receiptNo: row.receiptNo,
          netBdt: row.netBdt,
          method: row.method,
          chamberId: row.chamberId,
        },
      },
    });

    return row;
  }

  @Get("receipts")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.ASSISTANT, Role.DOCTOR)
  async listReceipts(
    @Req() req: { user: User },
    @Query("chamberId") chamberId?: string,
    @Query("date") date?: string
  ) {
    if (!chamberId || !/^[0-9a-f-]{36}$/i.test(chamberId)) {
      throw new BadRequestException("chamberId is required");
    }
    await this.assertChamberAccess(req.user, chamberId);
    const visitDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00.000Z`)
      : todayVisitDate();
    return this.prisma.clinicReceipt.findMany({
      where: { chamberId, visitDate },
      orderBy: { paidAt: "desc" },
      include: {
        patient: { select: { id: true, name: true, phone: true } },
        doctor: { select: { id: true, fullName: true, revenueSharePercent: true } },
        collectedBy: { select: { id: true, fullName: true } },
      },
    });
  }

  /** Daily cash-up: totals by method + doctor revenue share. */
  @Get("cash-up")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.ASSISTANT, Role.DOCTOR)
  async cashUp(
    @Req() req: { user: User },
    @Query("chamberId") chamberId?: string,
    @Query("date") date?: string
  ) {
    if (!chamberId || !/^[0-9a-f-]{36}$/i.test(chamberId)) {
      throw new BadRequestException("chamberId is required");
    }
    await this.assertChamberAccess(req.user, chamberId);
    const visitDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00.000Z`)
      : todayVisitDate();

    const rows = await this.prisma.clinicReceipt.findMany({
      where: { chamberId, visitDate },
      include: {
        doctor: { select: { id: true, fullName: true, revenueSharePercent: true } },
      },
    });

    const byMethod: Record<string, { count: number; gross: number; discount: number; net: number }> =
      {};
    const byDoctor: Record<
      string,
      {
        doctorId: string;
        doctorName: string;
        sharePercent: number;
        receiptCount: number;
        netBdt: number;
        doctorShareBdt: number;
        clinicShareBdt: number;
      }
    > = {};

    let gross = 0;
    let discount = 0;
    let net = 0;

    for (const r of rows) {
      gross += r.grossBdt;
      discount += r.discountBdt;
      net += r.netBdt;
      const m = r.method || "cash";
      if (!byMethod[m]) byMethod[m] = { count: 0, gross: 0, discount: 0, net: 0 };
      byMethod[m].count += 1;
      byMethod[m].gross += r.grossBdt;
      byMethod[m].discount += r.discountBdt;
      byMethod[m].net += r.netBdt;

      if (r.doctorId && r.doctor) {
        const pct = Math.min(100, Math.max(0, r.doctor.revenueSharePercent ?? 50));
        if (!byDoctor[r.doctorId]) {
          byDoctor[r.doctorId] = {
            doctorId: r.doctorId,
            doctorName: r.doctor.fullName,
            sharePercent: pct,
            receiptCount: 0,
            netBdt: 0,
            doctorShareBdt: 0,
            clinicShareBdt: 0,
          };
        }
        const bucket = byDoctor[r.doctorId];
        bucket.receiptCount += 1;
        bucket.netBdt += r.netBdt;
        const docCut = Math.round((r.netBdt * pct) / 100);
        bucket.doctorShareBdt += docCut;
        bucket.clinicShareBdt += r.netBdt - docCut;
      }
    }

    return {
      chamberId,
      visitDate: visitDate.toISOString().slice(0, 10),
      receiptCount: rows.length,
      totals: { grossBdt: gross, discountBdt: discount, netBdt: net },
      byMethod,
      doctorShares: Object.values(byDoctor),
      receipts: rows.map((r) => ({
        id: r.id,
        receiptNo: r.receiptNo,
        grossBdt: r.grossBdt,
        discountBdt: r.discountBdt,
        netBdt: r.netBdt,
        method: r.method,
        doctorName: r.doctor?.fullName || null,
        paidAt: r.paidAt,
      })),
    };
  }

  @Patch("doctors/:id/share")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  async patchShare(
    @Req() req: { user: User },
    @Param("id") id: string,
    @Body() dto: PatchShareDto
  ) {
    const doc = await this.prisma.user.findUnique({ where: { id } });
    if (!doc || doc.role !== Role.DOCTOR) {
      throw new NotFoundException("Doctor not found");
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: { revenueSharePercent: dto.revenueSharePercent },
      select: {
        id: true,
        fullName: true,
        email: true,
        revenueSharePercent: true,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        action: "cash.doctor_share.update",
        entityType: "User",
        entityId: id,
        meta: { revenueSharePercent: dto.revenueSharePercent },
      },
    });
    return updated;
  }
}

@Module({
  controllers: [CashController],
})
export class CashModule {}
