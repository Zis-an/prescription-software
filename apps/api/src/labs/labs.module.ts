import {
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
import { IsDateString, IsOptional, IsString } from "class-validator";
import { Role, User } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { PrismaService } from "../prisma/prisma.service";

class CreateLabDto {
  @IsString() name!: string;
  @IsString() value!: string;
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsString() flag?: string;
  @IsOptional() @IsDateString() observedAt?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() source?: string;
}

class LisIngestDto {
  @IsString() patientId!: string;
  @IsString() name!: string;
  @IsString() value!: string;
  @IsOptional() @IsString() code?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsString() flag?: string;
  @IsOptional() @IsDateString() observedAt?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() externalId?: string;
}

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
class LabsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("patients/:patientId/labs")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async listForPatient(
    @Param("patientId") patientId: string,
    @Query("take") take?: string
  ) {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException("Patient not found");
    const takeN = Math.min(100, Math.max(1, Number(take) || 30));
    return this.prisma.labObservation.findMany({
      where: { patientId },
      orderBy: { observedAt: "desc" },
      take: takeN,
    });
  }

  @Post("patients/:patientId/labs")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async createForPatient(
    @Req() req: { user: User },
    @Param("patientId") patientId: string,
    @Body() dto: CreateLabDto
  ) {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException("Patient not found");
    return this.prisma.labObservation.create({
      data: {
        patientId,
        name: dto.name.trim(),
        value: dto.value.trim(),
        code: dto.code?.trim() || null,
        unit: dto.unit?.trim() || null,
        flag: dto.flag?.trim() || null,
        observedAt: dto.observedAt ? new Date(dto.observedAt) : new Date(),
        notes: dto.notes?.trim() || null,
        source: dto.source?.trim() || "manual",
        createdById: req.user.id,
      },
    });
  }

  /** Partner / LIS push (foundation). Same auth as doctor/admin for now. */
  @Post("labs/lis-ingest")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async lisIngest(@Req() req: { user: User }, @Body() dto: LisIngestDto) {
    const patient = await this.prisma.patient.findUnique({ where: { id: dto.patientId } });
    if (!patient) throw new NotFoundException("Patient not found");
    return this.prisma.labObservation.create({
      data: {
        patientId: dto.patientId,
        name: dto.name.trim(),
        value: dto.value.trim(),
        code: dto.code?.trim() || dto.externalId?.trim() || null,
        unit: dto.unit?.trim() || null,
        flag: dto.flag?.trim() || null,
        observedAt: dto.observedAt ? new Date(dto.observedAt) : new Date(),
        notes: dto.notes?.trim() || null,
        source: "lis",
        createdById: req.user.id,
      },
    });
  }
}

@Module({ controllers: [LabsController] })
export class LabsModule {}
