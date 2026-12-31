/**
 * How a doctor's money receipts look in a chamber: logo, wording and which
 * fields show. The doctor sets it; an assistant of the chamber prints with it.
 */

import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, ParseUUIDPipe, Put, Query, Req, UseGuards } from "@nestjs/common";
import { Prisma, Role, type User } from "@prisma/client";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsObject, IsUUID } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { assertChamberAccess } from "../common/clinic-scope";
import { assertFeature } from "../org/feature-locks";
import { loadEffectiveOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";
import { cleanDesign, DesignError } from "./design";

class SaveDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID(undefined, { each: true }) chamberIds!: string[];
  @IsObject() design!: Record<string, unknown>;
}

type Authed = { user: User };

@Controller("receipt-design")
@UseGuards(JwtAuthGuard, RolesGuard)
class ReceiptDesignController {
  constructor(private readonly prisma: PrismaService) {}

  /** `{}` when the doctor has not made one: the standard receipt. */
  @Get()
  @Roles(Role.DOCTOR, Role.ASSISTANT)
  async get(@Req() req: Authed, @Query("chamberId", ParseUUIDPipe) chamberId: string, @Query("doctorId", ParseUUIDPipe) doctorId: string) {
    if (req.user.role === Role.DOCTOR) {
      if (doctorId !== req.user.id) throw new ForbiddenException("Not your receipts");
    } else {
      await assertChamberAccess(this.prisma, req.user, chamberId);
    }
    const row = await this.prisma.receiptDesign.findUnique({ where: { chamberId_doctorId: { chamberId, doctorId } } });
    return row?.design ?? {};
  }

  @Put()
  @Roles(Role.DOCTOR)
  async save(@Req() req: Authed, @Body() dto: SaveDto) {
    assertFeature(await loadEffectiveOrgControls(this.prisma, req.user), "visitFees", "Visit fees are locked by Super Admin or your clinic plan");
    const chamberIds = [...new Set(dto.chamberIds)].sort();
    for (const id of chamberIds) await assertChamberAccess(this.prisma, req.user, id);
    const doctorId = req.user.id;
    let design: Prisma.InputJsonObject;
    try {
      design = cleanDesign(dto.design);
    } catch (e) {
      if (e instanceof DesignError) throw new BadRequestException(e.message);
      throw e;
    }
    await this.prisma.$transaction([
      ...chamberIds.map((chamberId) => this.prisma.receiptDesign.upsert({ where: { chamberId_doctorId: { chamberId, doctorId } }, create: { chamberId, doctorId, design }, update: { design } })),
      this.prisma.auditLog.create({ data: { actorId: doctorId, action: "receipt.design", entityType: "ReceiptDesign", entityId: doctorId, meta: { chamberIds } } }),
    ]);
    return design;
  }
}

@Module({ controllers: [ReceiptDesignController] })
export class ReceiptDesignModule {}
