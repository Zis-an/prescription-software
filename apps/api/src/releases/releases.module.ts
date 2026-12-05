import {
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { IsBoolean, IsOptional, IsString } from "class-validator";
import { Role } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { PrismaService } from "../prisma/prisma.service";

class ReleaseDto {
  @IsString() version!: string;
  @IsOptional() @IsString() platform?: string;
  @IsString() fileName!: string;
  @IsString() downloadUrl!: string;
  @IsOptional() @IsString() sha256?: string;
  @IsOptional() @IsString() releaseNotes?: string;
  @IsOptional() @IsBoolean() isLatest?: boolean;
}

class PatchReleaseDto {
  @IsOptional() @IsString() version?: string;
  @IsOptional() @IsString() fileName?: string;
  @IsOptional() @IsString() downloadUrl?: string;
  @IsOptional() @IsString() sha256?: string;
  @IsOptional() @IsString() releaseNotes?: string;
  @IsOptional() @IsBoolean() isLatest?: boolean;
}

@Controller("releases")
class ReleasesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("latest")
  async latest(@Query("platform") platform = "win") {
    const row = await this.prisma.desktopRelease.findFirst({
      where: { platform: platform || "win", isLatest: true },
      orderBy: { publishedAt: "desc" },
    });
    if (!row) {
      return {
        available: false,
        platform: platform || "win",
        message: "No published Windows installer yet — ask Super Admin to publish a release.",
      };
    }
    return {
      available: true,
      id: row.id,
      version: row.version,
      platform: row.platform,
      fileName: row.fileName,
      downloadUrl: row.downloadUrl,
      sha256: row.sha256,
      releaseNotes: row.releaseNotes,
      publishedAt: row.publishedAt,
    };
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN)
  list() {
    return this.prisma.desktopRelease.findMany({
      orderBy: [{ publishedAt: "desc" }],
      take: 50,
    });
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN)
  async create(@Body() dto: ReleaseDto) {
    const platform = dto.platform || "win";
    if (dto.isLatest !== false) {
      await this.prisma.desktopRelease.updateMany({
        where: { platform, isLatest: true },
        data: { isLatest: false },
      });
    }
    return this.prisma.desktopRelease.create({
      data: {
        version: dto.version.trim(),
        platform,
        fileName: dto.fileName.trim(),
        downloadUrl: dto.downloadUrl.trim(),
        sha256: dto.sha256?.trim() || null,
        releaseNotes: dto.releaseNotes?.trim() || null,
        isLatest: dto.isLatest !== false,
      },
    });
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.SUPER_ADMIN)
  async update(@Param("id") id: string, @Body() dto: PatchReleaseDto) {
    const existing = await this.prisma.desktopRelease.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Release not found");
    if (dto.isLatest === true) {
      await this.prisma.desktopRelease.updateMany({
        where: { platform: existing.platform, isLatest: true },
        data: { isLatest: false },
      });
    }
    return this.prisma.desktopRelease.update({
      where: { id },
      data: {
        ...(dto.version !== undefined ? { version: dto.version.trim() } : {}),
        ...(dto.fileName !== undefined ? { fileName: dto.fileName.trim() } : {}),
        ...(dto.downloadUrl !== undefined ? { downloadUrl: dto.downloadUrl.trim() } : {}),
        ...(dto.sha256 !== undefined ? { sha256: dto.sha256?.trim() || null } : {}),
        ...(dto.releaseNotes !== undefined
          ? { releaseNotes: dto.releaseNotes?.trim() || null }
          : {}),
        ...(dto.isLatest !== undefined ? { isLatest: dto.isLatest } : {}),
      },
    });
  }
}

@Module({ controllers: [ReleasesController] })
export class ReleasesModule {}
