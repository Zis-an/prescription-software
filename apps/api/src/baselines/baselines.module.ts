/**
 * Baseline tests: which day's result of a test the doctor compares later ones
 * with. Only the mark is kept; the doctor app works out the change (patients/summary.ts).
 */

import { BadRequestException, Body, Controller, Get, Module, NotFoundException, Param, ParseUUIDPipe, Put, Req, UseGuards } from "@nestjs/common";
import { Role, type User } from "@prisma/client";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";
import { asDate, isoDay } from "../appointments/follow-up";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { patientWhereFor } from "../patients/patient-access";
import { PrismaService } from "../prisma/prisma.service";

class MarkDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(300) @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(300, { each: true }) tests!: string[];
  /** YYYY-MM-DD; null takes the mark off. */
  @IsOptional() @IsString() day?: string | null;
}

type Authed = { user: User };

@Controller("patients/:patientId/baselines")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR)
class BaselinesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string) {
    await this.assertPatient(req.user, patientId);
    return this.view(req.user, patientId);
  }

  @Put()
  async mark(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string, @Body() dto: MarkDto) {
    await this.assertPatient(req.user, patientId);
    const doctorId = req.user.id;
    const tests = [...new Set(dto.tests.map((t) => t.trim().toLowerCase()).filter(Boolean))].sort();
    if (!dto.day) {
      await this.prisma.testBaseline.deleteMany({ where: { patientId, doctorId, test: { in: tests } } });
    } else {
      const iso = isoDay(dto.day);
      if (!iso) throw new BadRequestException("The day is not a date");
      const day = asDate(iso);
      await this.prisma.$transaction(
        tests.map((test) => this.prisma.testBaseline.upsert({ where: { patientId_doctorId_test: { patientId, doctorId, test } }, create: { patientId, doctorId, test, day }, update: { day } })),
      );
    }
    return this.view(req.user, patientId);
  }

  /** Test name in lower case → day. */
  private async view(user: User, patientId: string): Promise<Record<string, string>> {
    const rows = await this.prisma.testBaseline.findMany({ where: { patientId, doctorId: user.id }, select: { test: true, day: true } });
    return Object.fromEntries(rows.map((r) => [r.test, r.day.toISOString().slice(0, 10)]));
  }

  private async assertPatient(user: User, id: string) {
    const p = await this.prisma.patient.findFirst({ where: { AND: [{ id }, patientWhereFor(user)] }, select: { id: true } });
    if (!p) throw new NotFoundException("Patient not found");
  }
}

@Module({ controllers: [BaselinesController] })
export class BaselinesModule {}
