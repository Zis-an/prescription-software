import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { IsArray, IsIn, IsOptional, IsString, IsUUID, ValidateNested } from "class-validator";
import { Type } from "class-transformer";
import { PrescriptionStatus, Role, User } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { NotifyModule } from "../notify/notify.module";
import { NotifyService } from "../notify/notify.service";
import type { NotifyChannel } from "../notify/notify.types";
import { PrismaService } from "../prisma/prisma.service";

class MedLineDto {
  @IsString() brand!: string;
  @IsOptional() @IsString() generic?: string;
  @IsOptional() @IsString() strength?: string;
  @IsOptional() @IsString() dose?: string;
  @IsOptional() @IsString() frequency?: string;
  @IsOptional() @IsString() duration?: string;
  @IsOptional() @IsString() instructions?: string;
  @IsOptional() @IsString() instructionsBn?: string;
  @IsOptional() @IsString() medicineId?: string;
}

class SignPrescriptionDto {
  @IsUUID() patientId!: string;
  @IsOptional() @IsUUID() chamberId?: string;
  @IsOptional() @IsString() chiefComplaint?: string;
  @IsOptional() @IsString() diagnosis?: string;
  @IsOptional() @IsString() advice?: string;
  @IsOptional() @IsString() adviceBn?: string;
  @IsOptional() @IsString() followUpDate?: string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MedLineDto)
  lines!: MedLineDto[];
}

class SharePrescriptionDto {
  @IsOptional()
  @IsIn(["sms", "whatsapp", "both"])
  channel?: "sms" | "whatsapp" | "both";

  /** Override destination; defaults to patient.phone */
  @IsOptional() @IsString() phone?: string;
}

@Controller("prescriptions")
class PrescriptionsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notify: NotifyService
  ) {}

  /** Timeline / admin overview — filter by patientId when provided */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DOCTOR, Role.SUPER_ADMIN, Role.ADMIN)
  @Get()
  async list(
    @Query("patientId") patientId?: string,
    @Query("take") take?: string
  ) {
    const limit = Math.min(Number(take) || 30, 100);
    return this.prisma.prescription.findMany({
      where: {
        ...(patientId ? { patientId } : {}),
        status: { in: [PrescriptionStatus.SIGNED, PrescriptionStatus.SUPERSEDED] },
      },
      orderBy: { signedAt: "desc" },
      take: limit,
      include: {
        lines: { orderBy: { sortOrder: "asc" } },
        patient: { select: { id: true, name: true, phone: true } },
        doctor: { select: { id: true, fullName: true, bmdcNumber: true } },
        chamber: { select: { id: true, name: true } },
      },
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DOCTOR, Role.SUPER_ADMIN, Role.ADMIN)
  @Post("sign")
  async sign(@Req() req: { user: User }, @Body() dto: SignPrescriptionDto) {
    const shareToken = randomBytes(16).toString("hex");
    const verifyCode = randomBytes(4).toString("hex").toUpperCase();

    const rx = await this.prisma.prescription.create({
      data: {
        patientId: dto.patientId,
        doctorId: req.user.id,
        chamberId: dto.chamberId,
        chiefComplaint: dto.chiefComplaint,
        diagnosis: dto.diagnosis,
        advice: dto.advice,
        adviceBn: dto.adviceBn,
        followUpDate: dto.followUpDate,
        status: PrescriptionStatus.SIGNED,
        signedAt: new Date(),
        shareToken,
        verifyCode,
        lines: {
          create: dto.lines.map((line, i) => ({
            brand: line.brand,
            generic: line.generic,
            strength: line.strength,
            dose: line.dose,
            frequency: line.frequency,
            duration: line.duration,
            instructions: line.instructions,
            instructionsBn: line.instructionsBn,
            medicineId: line.medicineId,
            sortOrder: i,
          })),
        },
      },
      include: { lines: true, patient: true },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        action: "prescription.sign",
        entityType: "Prescription",
        entityId: rx.id,
      },
    });

    return rx;
  }

  /**
   * Doctor: deliver share link + verify code via SMS and/or WhatsApp.
   * Uses console dry-run until NOTIFY_* provider credentials are set.
   */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DOCTOR, Role.SUPER_ADMIN, Role.ADMIN)
  @Post(":id/share")
  async share(
    @Req() req: { user: User },
    @Param("id") id: string,
    @Body() dto: SharePrescriptionDto
  ) {
    const rx = await this.prisma.prescription.findUnique({
      where: { id },
      include: {
        patient: { select: { id: true, name: true, phone: true } },
        doctor: { select: { id: true, fullName: true } },
      },
    });
    if (!rx || !rx.shareToken || rx.status !== PrescriptionStatus.SIGNED) {
      throw new NotFoundException("Signed prescription not found");
    }

    const to = (dto.phone || rx.patient.phone || "").trim();
    if (!to) {
      throw new BadRequestException("Patient has no phone — pass phone in the request body");
    }

    const channelPref = dto.channel || "sms";
    const channels: NotifyChannel[] =
      channelPref === "both" ? ["sms", "whatsapp"] : [channelPref];

    const body = this.notify.buildShareBody({
      patientName: rx.patient.name,
      doctorName: rx.doctor.fullName,
      verifyCode: rx.verifyCode,
      shareToken: rx.shareToken,
    });

    const deliveries = await this.notify.sendChannels(channels, { to, body });

    await this.prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        action: "prescription.share",
        entityType: "Prescription",
        entityId: rx.id,
        meta: {
          to,
          channels,
          deliveries: JSON.parse(JSON.stringify(deliveries)),
          shareUrl: this.notify.buildShareUrl(rx.shareToken),
        },
      },
    });

    return {
      prescriptionId: rx.id,
      shareToken: rx.shareToken,
      verifyCode: rx.verifyCode,
      shareUrl: this.notify.buildShareUrl(rx.shareToken),
      to,
      deliveries,
      notify: this.notify.status(),
    };
  }

  /** Patient panel — view by share token (no auth) */
  @Get("share/:token")
  async byShare(@Param("token") token: string) {
    const rx = await this.prisma.prescription.findUnique({
      where: { shareToken: token },
      include: {
        lines: { orderBy: { sortOrder: "asc" } },
        patient: { select: { name: true, ageYears: true, sex: true, phone: true } },
        doctor: { select: { fullName: true, bmdcNumber: true } },
        chamber: {
          select: {
            name: true,
            address: true,
            phone: true,
            logoUrl: true,
            padAccent: true,
          },
        },
      },
    });
    if (!rx || rx.status !== PrescriptionStatus.SIGNED) {
      throw new NotFoundException("Prescription not found");
    }
    return rx;
  }

  /** Pharmacy verify */
  @Get("verify/:code")
  async verify(@Param("code") code: string) {
    const rx = await this.prisma.prescription.findUnique({
      where: { verifyCode: code.toUpperCase() },
      include: {
        lines: { orderBy: { sortOrder: "asc" } },
        patient: { select: { name: true, ageYears: true, sex: true } },
        doctor: { select: { fullName: true, bmdcNumber: true } },
      },
    });
    if (!rx) throw new NotFoundException("Invalid verify code");
    return {
      valid: true,
      isLatest: rx.status === PrescriptionStatus.SIGNED,
      version: rx.version,
      status: rx.status,
      signedAt: rx.signedAt,
      doctor: rx.doctor,
      patient: rx.patient,
      lines: rx.lines,
    };
  }
}

@Module({
  imports: [NotifyModule],
  controllers: [PrescriptionsController],
})
export class PrescriptionsModule {}
