import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards, Module } from "@nestjs/common";
import { IsBoolean, IsIn, IsInt, IsOptional, IsString } from "class-validator";
import { Role, User } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { PrismaService } from "../prisma/prisma.service";

class CreateChamberDto {
  @IsString() name!: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() hours?: string;
  @IsOptional() @IsInt() feeBdt?: number;
  @IsOptional() @IsString() logoUrl?: string;
  @IsOptional() @IsString() padAccent?: string;
  @IsOptional() @IsIn(["a4", "a5"]) paperDefault?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class UpdateChamberDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() hours?: string;
  @IsOptional() @IsInt() feeBdt?: number;
  @IsOptional() @IsString() logoUrl?: string;
  @IsOptional() @IsString() padAccent?: string;
  @IsOptional() @IsIn(["a4", "a5"]) paperDefault?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

@Controller("chambers")
@UseGuards(JwtAuthGuard, RolesGuard)
class ChambersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR, Role.ASSISTANT)
  async list(@Req() req: { user: User }) {
    // Admins see every chamber; clinicians only see memberships.
    if (req.user.role === Role.SUPER_ADMIN || req.user.role === Role.ADMIN) {
      return this.prisma.chamber.findMany({ orderBy: { name: "asc" } });
    }
    const links = await this.prisma.userChamber.findMany({
      where: { userId: req.user.id },
      include: { chamber: true },
      orderBy: { chamber: { name: "asc" } },
    });
    return links.map((l) => l.chamber);
  }

  @Post()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  create(@Body() dto: CreateChamberDto) {
    return this.prisma.chamber.create({ data: dto });
  }

  @Patch(":id")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  update(@Param("id") id: string, @Body() dto: UpdateChamberDto) {
    return this.prisma.chamber.update({ where: { id }, data: dto });
  }
}

@Module({ controllers: [ChambersController] })
export class ChambersModule {}
