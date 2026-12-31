/**
 * Immunisation record: the vaccine doses a patient had, here or elsewhere. All
 * of the patient's doctors see them; the one who recorded a dose may change it.
 * Which doses are due is worked out in the doctor app (patients/vaccines/schedule.ts).
 */

import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { Prisma, Role, type User } from "@prisma/client";
import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { asDate, clinicDay, isoDay } from "../appointments/follow-up";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { isUniqueViolation } from "../common/queue-serial";
import { patientWhereFor } from "../patients/patient-access";
import { PrismaService } from "../prisma/prisma.service";

class DetailsDto {
  /** YYYY-MM-DD; null when it was given but nobody knows when. */
  @IsOptional() @IsString() givenOn?: string | null;
  @IsOptional() @IsString() nextOn?: string | null;
  @IsOptional() @IsString() @MaxLength(120) brand?: string;
  @IsOptional() @IsString() @MaxLength(60) batchNo?: string;
  @IsOptional() @IsString() @MaxLength(120) place?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
class DoseDto extends DetailsDto {
  @IsUUID() id!: string;
  @IsOptional() @Matches(/^[a-z0-9]{2,20}$/) code?: string;
  @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsOptional() @IsInt() @Min(1) @Max(20) dose?: number;
}
class RecordDto {
  /** Everything given at one visit, saved together or not at all. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => DoseDto) items!: DoseDto[];
}

type Authed = { user: User };
const TWICE = "This dose is already recorded for the patient";

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR)
class VaccinesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("patients/:patientId/vaccines")
  async list(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string) {
    await this.patient(req.user, patientId);
    return this.view(patientId);
  }

  @Post("patients/:patientId/vaccines")
  async record(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string, @Body() dto: RecordDto) {
    const { born } = await this.patient(req.user, patientId);
    const doctorId = req.user.id;
    const data = dto.items.map((d) => ({ id: d.id, patientId, doctorId, code: d.code ?? null, name: d.name.trim(), dose: d.dose ?? null, ...this.details(d, null, born) }));
    // Sent twice (a second click, a retry): it is saved already.
    const known = await this.prisma.patientVaccine.count({ where: { id: { in: data.map((d) => d.id) }, patientId, doctorId } });
    if (known < data.length) {
      try {
        await this.prisma.patientVaccine.createMany({ data });
      } catch (e) {
        if (isUniqueViolation(e)) throw new ConflictException(TWICE);
        throw e;
      }
    }
    return this.view(patientId);
  }

  @Patch("vaccines/:id")
  async change(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string, @Body() dto: DetailsDto) {
    const was = await this.own(req.user, id);
    const { born } = await this.patient(req.user, was.patientId);
    await this.prisma.patientVaccine.update({ where: { id }, data: this.details(dto, was, born) });
    return this.view(was.patientId);
  }

  /** For a dose recorded by mistake. What was removed stays in the activity log. */
  @Delete("vaccines/:id")
  async remove(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string) {
    const was = await this.own(req.user, id);
    await this.prisma.$transaction([
      this.prisma.patientVaccine.delete({ where: { id } }),
      this.prisma.auditLog.create({
        data: { actorId: req.user.id, action: "vaccine.delete", entityType: "PatientVaccine", entityId: id, meta: { patientId: was.patientId, name: was.name, dose: was.dose, givenOn: was.givenOn?.toISOString().slice(0, 10) ?? null, batchNo: was.batchNo } },
      }),
    ]);
    return this.view(was.patientId);
  }

  private details(d: DetailsDto, was: { givenOn: Date | null; nextOn: Date | null } | null, born: string | null) {
    const day = (v: string | null | undefined, old: Date | null | undefined, what: string) => {
      if (v === undefined) return old?.toISOString().slice(0, 10) ?? null;
      if (v === null || v === "") return null;
      const ok = isoDay(v);
      if (!ok) throw new BadRequestException(`${what} is not a date`);
      return ok;
    };
    const givenOn = day(d.givenOn, was?.givenOn, "The date given");
    const nextOn = day(d.nextOn, was?.nextOn, "The next date");
    if (givenOn && givenOn > clinicDay(new Date())) throw new BadRequestException("The date given is in the future");
    if (givenOn && born && givenOn < born) throw new BadRequestException("The date given is before the patient was born");
    if (givenOn && nextOn && nextOn <= givenOn) throw new BadRequestException("The next date must be after the date given");
    const text = (v?: string) => (v === undefined ? undefined : v.trim() || null);
    return { givenOn: givenOn ? asDate(givenOn) : null, nextOn: nextOn ? asDate(nextOn) : null, brand: text(d.brand), batchNo: text(d.batchNo), place: text(d.place), note: text(d.note) };
  }

  private async view(patientId: string) {
    const rows = await this.prisma.patientVaccine.findMany({
      where: { patientId },
      orderBy: [{ givenOn: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
      include: { doctor: { select: { id: true, fullName: true } } },
    } satisfies Prisma.PatientVaccineFindManyArgs);
    return rows.map((r) => ({ ...r, givenOn: r.givenOn?.toISOString().slice(0, 10) ?? null, nextOn: r.nextOn?.toISOString().slice(0, 10) ?? null }));
  }

  /** `born` only when the date of birth is really known. */
  private async patient(user: User, id: string) {
    const p = await this.prisma.patient.findFirst({ where: { AND: [{ id }, patientWhereFor(user)] }, select: { birthDate: true, birthPrecision: true } });
    if (!p) throw new NotFoundException("Patient not found");
    return { born: p.birthDate && p.birthPrecision === "exact" ? p.birthDate.toISOString().slice(0, 10) : null };
  }

  private async own(user: User, id: string) {
    const v = await this.prisma.patientVaccine.findFirst({ where: { id, doctorId: user.id } });
    if (!v) throw new NotFoundException("Only the doctor who recorded this dose can change it");
    return v;
  }
}

@Module({ controllers: [VaccinesController] })
export class VaccinesModule {}
