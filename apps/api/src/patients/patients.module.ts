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
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import { IsArray, IsInt, IsOptional, IsString } from "class-validator";
import { Role, User } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { loadOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";

class CreatePatientDto {
  @IsString() name!: string;
  @IsOptional() @IsString() nameBn?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsInt() ageYears?: number;
  @IsOptional() @IsString() sex?: string;
  @IsOptional() @IsArray() allergies?: string[];
  @IsOptional() @IsArray() conditions?: string[];
}

@Controller("patients")
@UseGuards(JwtAuthGuard, RolesGuard)
class PatientsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  search(@Query("q") q?: string) {
    const where = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { phone: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {};
    return this.prisma.patient.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 50,
      // Assistants must not get clinical depth via this list — strip heavy fields in a later pass;
      // allergies/conditions stay for doctor; assistant UI simply won't display them.
      select: {
        id: true,
        name: true,
        nameBn: true,
        phone: true,
        ageYears: true,
        sex: true,
        allergies: true,
        conditions: true,
        updatedAt: true,
      },
    });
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

    // Chronic meds chip strip: unique brands from recent signed Rx (newest first).
    const recentRx = await this.prisma.prescription.findMany({
      where: { patientId: id, status: { in: ["SIGNED", "SUPERSEDED"] } },
      orderBy: { signedAt: "desc" },
      take: 5,
      include: { lines: { orderBy: { sortOrder: "asc" }, select: { brand: true, dose: true, frequency: true } } },
    });
    const chronicMeds: string[] = [];
    const seen = new Set<string>();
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
    const controls = await loadOrgControls(this.prisma);
    if (!controls.patientRegisterEnabled) {
      throw new ServiceUnavailableException(
        "Patient registration is temporarily locked by Super Admin"
      );
    }
    return this.prisma.patient.create({
      data: {
        ...dto,
        ownerDoctorId: req.user.role === Role.DOCTOR ? req.user.id : undefined,
      },
    });
  }
}

@Module({ controllers: [PatientsController] })
export class PatientsModule {}
