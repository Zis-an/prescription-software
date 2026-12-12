import {
  Body,
  Controller,
  Delete,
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
import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
} from "class-validator";
import { LibraryKind, Prisma, Role, User } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { loadEffectiveOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";

class CreateLibraryDto {
  @IsEnum(LibraryKind) kind!: LibraryKind;
  @IsString() @MinLength(2) title!: string;
  @IsString() @MinLength(2) summary!: string;
  @IsString() @MinLength(2) body!: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsString() coverAccent?: string;
  @IsOptional() @IsString() sourceUrl?: string;
  @IsOptional() @IsObject() meta?: Record<string, unknown>;
  @IsOptional() @IsBoolean() published?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() sortOrder?: number;
}

class UpdateLibraryDto {
  @IsOptional() @IsEnum(LibraryKind) kind?: LibraryKind;
  @IsOptional() @IsString() @MinLength(2) title?: string;
  @IsOptional() @IsString() @MinLength(2) summary?: string;
  @IsOptional() @IsString() @MinLength(2) body?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsString() coverAccent?: string;
  @IsOptional() @IsString() sourceUrl?: string;
  @IsOptional() @IsObject() meta?: Record<string, unknown>;
  @IsOptional() @IsBoolean() published?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() sortOrder?: number;
}

@Controller("library")
@UseGuards(JwtAuthGuard, RolesGuard)
class LibraryController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async list(
    @Req() req: { user: User },
    @Query("kind") kind?: string,
    @Query("q") q?: string,
    @Query("take") take?: string
  ) {
    const isSuper = req.user.role === Role.SUPER_ADMIN;
    const isPlatformAdmin = req.user.role === Role.ADMIN && !req.user.clinicId;
    const isAdmin = isSuper || isPlatformAdmin;
    if (!isSuper) {
      const controls = await loadEffectiveOrgControls(this.prisma, req.user);
      if (!controls.libraryEnabled) {
        throw new ServiceUnavailableException(
          "Doctor Library is locked by Super Admin or your clinic plan"
        );
      }
    }
    const limit = Math.min(Math.max(Number(take) || 60, 1), 200);
    const kindFilter =
      kind && Object.values(LibraryKind).includes(kind as LibraryKind)
        ? (kind as LibraryKind)
        : undefined;
    const query = (q || "").trim();
    const tokens = query
      ? query
          .toLowerCase()
          .split(/[^a-z0-9+]+/i)
          .filter((t) => t === "3d" || t.length > 2)
          .slice(0, 8)
      : [];

    return this.prisma.libraryItem.findMany({
      where: {
        ...(isAdmin ? {} : { published: true }),
        ...(kindFilter ? { kind: kindFilter } : {}),
        ...(tokens.length
          ? {
              OR: tokens.flatMap((t) => [
                { title: { contains: t, mode: "insensitive" as const } },
                { summary: { contains: t, mode: "insensitive" as const } },
                { body: { contains: t, mode: "insensitive" as const } },
                { tags: { has: t } },
              ]),
            }
          : {}),
      },
      orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }],
      take: limit,
      include: {
        createdBy: { select: { id: true, fullName: true, role: true } },
      },
    });
  }

  @Get(":id")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async get(@Req() req: { user: User }, @Param("id") id: string) {
    const isSuper = req.user.role === Role.SUPER_ADMIN;
    const isPlatformAdmin = req.user.role === Role.ADMIN && !req.user.clinicId;
    if (!isSuper) {
      const controls = await loadEffectiveOrgControls(this.prisma, req.user);
      if (!controls.libraryEnabled) {
        throw new ServiceUnavailableException(
          "Doctor Library is locked by Super Admin or your clinic plan"
        );
      }
    }
    const item = await this.prisma.libraryItem.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, fullName: true, role: true } },
      },
    });
    if (!item) throw new NotFoundException("Library item not found");
    if (!item.published && !isSuper && !isPlatformAdmin) {
      throw new NotFoundException("Library item not found");
    }
    return item;
  }

  @Post()
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  create(@Req() req: { user: User }, @Body() dto: CreateLibraryDto) {
    if (req.user.role === Role.ADMIN && req.user.clinicId) {
      throw new ForbiddenException("Clinic admins cannot publish org library items");
    }
    return this.prisma.libraryItem.create({
      data: {
        kind: dto.kind,
        title: dto.title,
        summary: dto.summary,
        body: dto.body,
        tags: (dto.tags || []).map((t) => String(t).toLowerCase()),
        coverAccent: dto.coverAccent || "#0b5f4b",
        sourceUrl: dto.sourceUrl,
        meta:
          dto.meta === undefined
            ? undefined
            : (dto.meta as Prisma.InputJsonValue),
        published: dto.published ?? true,
        sortOrder: dto.sortOrder ?? 0,
        createdById: req.user.id,
      },
    });
  }

  @Patch(":id")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  async update(
    @Req() req: { user: User },
    @Param("id") id: string,
    @Body() dto: UpdateLibraryDto
  ) {
    if (req.user.role === Role.ADMIN && req.user.clinicId) {
      throw new ForbiddenException("Clinic admins cannot edit org library items");
    }
    try {
      return await this.prisma.libraryItem.update({
        where: { id },
        data: {
          kind: dto.kind,
          title: dto.title,
          summary: dto.summary,
          body: dto.body,
          coverAccent: dto.coverAccent,
          sourceUrl: dto.sourceUrl,
          meta: dto.meta === undefined ? undefined : (dto.meta as Prisma.InputJsonValue),
          published: dto.published,
          sortOrder: dto.sortOrder,
          tags: dto.tags ? dto.tags.map((t) => String(t).toLowerCase()) : undefined,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new NotFoundException("Library item not found");
      }
      throw err;
    }
  }

  @Delete(":id")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  async remove(@Req() req: { user: User }, @Param("id") id: string) {
    if (req.user.role === Role.ADMIN && req.user.clinicId) {
      throw new ForbiddenException("Clinic admins cannot delete org library items");
    }
    try {
      await this.prisma.libraryItem.delete({ where: { id } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new NotFoundException("Library item not found");
      }
      throw err;
    }
    return { ok: true };
  }
}

@Module({ controllers: [LibraryController] })
export class LibraryModule {}
