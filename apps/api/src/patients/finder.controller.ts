import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Prisma, Role, User } from "@prisma/client";
import { IsObject, IsString, MaxLength } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { PrismaService } from "../prisma/prisma.service";
import { parseFinder, SUGGEST_FIELDS, suggestSql } from "./finder";
import { minePatient } from "./patient-access";

const MAX_SAVED = 50;

class SaveSearchDto {
  @IsString() @MaxLength(80) name!: string;
  @IsObject() filter!: Record<string, unknown>;
}

/** Patient finder: suggestions and saved searches. The results are `GET /patients/mine?f=`. */
@Controller("patient-finder")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR)
export class FinderController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("suggest")
  async suggest(@Req() req: { user: User }, @Query("field") raw?: string, @Query("q") q?: string) {
    const field = SUGGEST_FIELDS.find((f) => f === raw);
    if (!field) throw new BadRequestException("Unknown field");
    const rows = await this.prisma.$queryRaw<Array<{ name: string }>>(
      suggestSql(field, String(q ?? "").trim().slice(0, 80), req.user.id, minePatient(req.user.id)),
    );
    return rows.map((r) => r.name);
  }

  @Get("saved")
  saved(@Req() req: { user: User }) {
    return this.prisma.patientSearch.findMany({ where: { doctorId: req.user.id }, orderBy: { name: "asc" }, select: { id: true, name: true, filter: true } });
  }

  /** Saving under a name that is taken replaces that search; the app asks first. */
  @Post("saved")
  async save(@Req() req: { user: User }, @Body() dto: SaveSearchDto) {
    const doctorId = req.user.id;
    const name = dto.name.trim();
    if (!name) throw new BadRequestException("Give the search a name");
    const parsed = parseFinder(dto.filter);
    if (!parsed) throw new BadRequestException("Add a rule first");
    const others = await this.prisma.patientSearch.count({ where: { doctorId, name: { not: name } } });
    if (others >= MAX_SAVED) throw new BadRequestException(`You can keep ${MAX_SAVED} searches. Delete one first.`);
    const filter = parsed as unknown as Prisma.InputJsonValue;
    return this.prisma.patientSearch.upsert({
      where: { doctorId_name: { doctorId, name } },
      create: { doctorId, name, filter },
      update: { filter },
      select: { id: true, name: true, filter: true },
    });
  }

  @Delete("saved/:id")
  async remove(@Req() req: { user: User }, @Param("id") id: string) {
    const { count } = await this.prisma.patientSearch.deleteMany({ where: { id, doctorId: req.user.id } });
    if (!count) throw new NotFoundException("Search not found");
    return { ok: true };
  }
}
