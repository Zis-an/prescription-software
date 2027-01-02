/**
 * Disease-control log: medicines a patient takes for long, with every dose
 * change, effect, side effect and the tests to repeat. All of the patient's
 * doctors see it; the one who added a medicine keeps its log. Which tests are
 * due is worked out in the doctor app (patients/longterm/log.ts).
 */

import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { Prisma, Role, type User } from "@prisma/client";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { asDate, clinicDay, isoDay } from "../appointments/follow-up";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { isUniqueViolation } from "../common/queue-serial";
import { patientWhereFor } from "../patients/patient-access";
import { PrismaService } from "../prisma/prisma.service";

class TestDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsInt() @Min(1) @Max(60) every!: number;
  @IsIn(["weeks", "months"]) unit!: "weeks" | "months";
}
class MedicineDto {
  @IsString() @IsNotEmpty() @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(160) reason?: string;
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => TestDto) tests!: TestDto[];
}
/** A whole line; what is left out is empty. */
class LineDto {
  /** YYYY-MM-DD */
  @IsString() day!: string;
  @IsOptional() @IsBoolean() stopped?: boolean;
  @IsOptional() @IsString() @MaxLength(160) dose?: string;
  @IsOptional() @IsString() @MaxLength(120) effect?: string;
  @IsOptional() @IsString() @MaxLength(300) sideEffects?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(120, { each: true }) testsDone?: string[];
}
class NewLineDto extends LineDto {
  @IsUUID() id!: string;
}
class NewMedicineDto extends MedicineDto {
  @IsUUID() id!: string;
  @IsNotEmpty() @ValidateNested() @Type(() => NewLineDto) start!: NewLineDto;
}

type Authed = { user: User };
const ORDER = [{ day: "asc" }, { createdAt: "asc" }] satisfies Prisma.LongTermEntryOrderByWithRelationInput[];

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR)
class LongTermController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("patients/:patientId/long-term")
  async list(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string) {
    await this.patient(req.user, patientId);
    return this.view(patientId);
  }

  @Post("patients/:patientId/long-term")
  async add(@Req() req: Authed, @Param("patientId", ParseUUIDPipe) patientId: string, @Body() dto: NewMedicineDto) {
    await this.patient(req.user, patientId);
    if (dto.start.stopped) throw new BadRequestException("A medicine is started before it is stopped");
    const start = { id: dto.start.id, ...this.line(dto.start) };
    await this.once(
      () => this.prisma.longTermMedicine.create({ data: { id: dto.id, patientId, doctorId: req.user.id, ...this.about(dto), entries: { create: start } } }),
      () => this.prisma.longTermMedicine.count({ where: { id: dto.id, patientId, doctorId: req.user.id } }),
    );
    return this.view(patientId);
  }

  @Patch("long-term/:id")
  async change(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string, @Body() dto: MedicineDto) {
    const was = await this.own(req.user, { id });
    await this.prisma.longTermMedicine.update({ where: { id }, data: this.about(dto) });
    return this.view(was.patientId);
  }

  /** For a medicine added by mistake. What was removed stays in the activity log. */
  @Delete("long-term/:id")
  async remove(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string) {
    const was = await this.own(req.user, { id });
    await this.prisma.$transaction([
      this.prisma.longTermMedicine.delete({ where: { id } }),
      this.prisma.auditLog.create({
        data: { actorId: req.user.id, action: "longterm.delete", entityType: "LongTermMedicine", entityId: id, meta: { patientId: was.patientId, name: was.name, reason: was.reason, tests: was.tests, lines: was.entries.map(shown) } as Prisma.InputJsonObject },
      }),
    ]);
    return this.view(was.patientId);
  }

  @Post("long-term/:id/entries")
  async record(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string, @Body() dto: NewLineDto) {
    const was = await this.own(req.user, { id });
    const line = this.line(dto);
    if (line.day < was.entries[0].day) throw new BadRequestException("This is before the medicine was started. Change the first line instead");
    await this.once(
      () => this.prisma.longTermEntry.create({ data: { id: dto.id, medicineId: id, ...line } }),
      () => this.prisma.longTermEntry.count({ where: { id: dto.id, medicineId: id } }),
    );
    return this.view(was.patientId);
  }

  @Patch("long-term/entries/:id")
  async changeLine(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string, @Body() dto: LineDto) {
    const was = await this.own(req.user, { entries: { some: { id } } });
    const line = this.line(dto);
    const others = was.entries.filter((e) => e.id !== id);
    if (was.entries[0].id === id) {
      if (line.stopped) throw new BadRequestException("The first line says when the medicine was started");
      if (others.length && line.day > others[0].day) throw new BadRequestException("The start cannot be after the next line");
    } else if (line.day < others[0].day) throw new BadRequestException("This is before the medicine was started");
    await this.prisma.longTermEntry.update({ where: { id }, data: line });
    return this.view(was.patientId);
  }

  @Delete("long-term/entries/:id")
  async removeLine(@Req() req: Authed, @Param("id", ParseUUIDPipe) id: string) {
    const was = await this.own(req.user, { entries: { some: { id } } });
    if (was.entries[0].id === id) throw new BadRequestException("The first line stays. Remove the medicine instead");
    await this.prisma.$transaction([
      this.prisma.longTermEntry.delete({ where: { id } }),
      this.prisma.auditLog.create({
        data: { actorId: req.user.id, action: "longterm.line.delete", entityType: "LongTermEntry", entityId: id, meta: { patientId: was.patientId, name: was.name, line: shown(was.entries.find((e) => e.id === id)!) } as Prisma.InputJsonObject },
      }),
    ]);
    return this.view(was.patientId);
  }

  private about(d: MedicineDto) {
    const name = d.name.trim();
    if (!name) throw new BadRequestException("Write the medicine's name");
    const tests = d.tests.map((t) => ({ name: t.name.trim(), every: t.every, unit: t.unit }));
    if (tests.some((t) => !t.name)) throw new BadRequestException("Write the test's name");
    if (new Set(tests.map((t) => t.name.toLowerCase())).size < tests.length) throw new BadRequestException("The same test is there twice");
    return { name, reason: d.reason?.trim() || null, tests };
  }

  private line(d: LineDto) {
    const day = isoDay(d.day);
    if (!day) throw new BadRequestException("The date is not a date");
    if (day > clinicDay(new Date())) throw new BadRequestException("The date is in the future");
    const text = (v?: string) => v?.trim() || null;
    const testsDone = [...new Set((d.testsDone ?? []).map((t) => t.trim()).filter(Boolean))];
    return { day: asDate(day), stopped: !!d.stopped, dose: d.stopped ? null : text(d.dose), effect: text(d.effect), sideEffects: text(d.sideEffects), note: text(d.note), testsDone };
  }

  /** Sent twice (a second click, a retry): it is saved already. */
  private async once(save: () => Promise<unknown>, saved: () => Promise<number>) {
    try {
      await save();
    } catch (e) {
      if (!isUniqueViolation(e) || !(await saved())) throw e;
    }
  }

  private async view(patientId: string) {
    const rows = await this.prisma.longTermMedicine.findMany({
      where: { patientId },
      orderBy: { createdAt: "asc" },
      include: { entries: { orderBy: ORDER }, doctor: { select: { id: true, fullName: true } } },
    });
    return rows.map((m) => ({ id: m.id, name: m.name, reason: m.reason, tests: m.tests, doctor: m.doctor, entries: m.entries.map(shown) }));
  }

  private async patient(user: User, id: string) {
    const p = await this.prisma.patient.findFirst({ where: { AND: [{ id }, patientWhereFor(user)] }, select: { id: true } });
    if (!p) throw new NotFoundException("Patient not found");
  }

  private async own(user: User, where: Prisma.LongTermMedicineWhereInput) {
    const m = await this.prisma.longTermMedicine.findFirst({ where: { AND: [where, { doctorId: user.id, patient: patientWhereFor(user) }] }, include: { entries: { orderBy: ORDER } } });
    if (!m) throw new NotFoundException("Only the doctor who added this medicine can change it");
    return m;
  }
}

const shown = (e: Prisma.LongTermEntryGetPayload<object>) => ({
  id: e.id,
  day: e.day.toISOString().slice(0, 10),
  stopped: e.stopped,
  dose: e.dose,
  effect: e.effect,
  sideEffects: e.sideEffects,
  note: e.note,
  testsDone: e.testsDone,
});

@Module({ controllers: [LongTermController] })
export class LongTermModule {}
