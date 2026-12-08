import {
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
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import { IsArray, IsInt, IsNumber, IsOptional, IsString } from "class-validator";
import { Role, User } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { loadEffectiveOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";

class CreatePatientDto {
  @IsString() name!: string;
  @IsOptional() @IsString() nameBn?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsInt() ageYears?: number;
  @IsOptional() @IsString() sex?: string;
  @IsOptional() @IsNumber() weightKg?: number;
  @IsOptional() @IsNumber() heightCm?: number;
  @IsOptional() @IsString() bloodGroup?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsArray() chronicMeds?: string[];
  @IsOptional() @IsArray() allergies?: string[];
  @IsOptional() @IsArray() conditions?: string[];
  /** Chamber used for intake — resolves ownerDoctorId for assistant creates. */
  @IsOptional() @IsString() chamberId?: string;
}

class UpdatePatientDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() nameBn?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsInt() ageYears?: number;
  @IsOptional() @IsString() sex?: string;
  @IsOptional() @IsNumber() weightKg?: number;
  @IsOptional() @IsNumber() heightCm?: number;
  @IsOptional() @IsString() bloodGroup?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsArray() chronicMeds?: string[];
  @IsOptional() @IsArray() allergies?: string[];
  @IsOptional() @IsArray() conditions?: string[];
}

@Controller("patients")
@UseGuards(JwtAuthGuard, RolesGuard)
class PatientsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  async search(
    @Req() req: { user: User },
    @Query("q") q?: string,
    @Query("take") take?: string,
    @Query("page") page?: string
  ) {
    const where = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {};
    const clinical = req.user.role !== Role.ASSISTANT;
    const takeN = Math.min(100, Math.max(1, Number(take) || 25));
    const pageN = Math.max(1, Number(page) || 1);
    const skip = (pageN - 1) * takeN;
    const select = clinical
      ? {
          id: true,
          name: true,
          nameBn: true,
          phone: true,
          ageYears: true,
          sex: true,
          weightKg: true,
          heightCm: true,
          bloodGroup: true,
          address: true,
          chronicMeds: true,
          allergies: true,
          conditions: true,
          updatedAt: true,
        }
      : {
          id: true,
          name: true,
          nameBn: true,
          phone: true,
          ageYears: true,
          sex: true,
          address: true,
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

  @Get(":id")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async get(@Param("id") id: string) {
    // Demo localStorage ids like "P-10088" are not Postgres UUIDs — reject cleanly.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new NotFoundException("Patient not found");
    }
    const patient = await this.prisma.patient.findUnique({ where: { id } });
    if (!patient) throw new NotFoundException("Patient not found");

    // Chip strip: stored chronicMeds first, then unique brands from recent signed Rx.
    const recentRx = await this.prisma.prescription.findMany({
      where: { patientId: id, status: { in: ["SIGNED", "SUPERSEDED"] } },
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
    return this.prisma.patient.create({
      data: {
        ...fields,
        ownerDoctorId,
      },
    });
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
    const existing = await this.prisma.patient.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Patient not found");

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

    return this.prisma.patient.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.nameBn !== undefined ? { nameBn: dto.nameBn } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.ageYears !== undefined ? { ageYears: dto.ageYears } : {}),
        ...(dto.sex !== undefined ? { sex: dto.sex } : {}),
        ...(dto.weightKg !== undefined ? { weightKg: dto.weightKg } : {}),
        ...(dto.heightCm !== undefined ? { heightCm: dto.heightCm } : {}),
        ...(dto.bloodGroup !== undefined ? { bloodGroup: dto.bloodGroup } : {}),
        ...(dto.address !== undefined ? { address: dto.address } : {}),
        ...(clinicalOk && dto.chronicMeds !== undefined ? { chronicMeds: dto.chronicMeds } : {}),
        ...(clinicalOk && dto.allergies !== undefined ? { allergies: dto.allergies } : {}),
        ...(clinicalOk && dto.conditions !== undefined ? { conditions: dto.conditions } : {}),
      },
    });
  }
}

@Module({ controllers: [PatientsController] })
export class PatientsModule {}
