import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Role, User } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { CreateUserDto, UpdateUserDto } from "./dto/create-user.dto";

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  list(actor: User) {
    const where =
      actor.role === Role.SUPER_ADMIN
        ? {}
        : { role: { not: Role.SUPER_ADMIN } };

    return this.prisma.user
      .findMany({
        where,
        orderBy: [{ role: "asc" }, { fullName: "asc" }],
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          role: true,
          bmdcNumber: true,
          specialty: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          chambers: {
            select: {
              chamber: { select: { id: true, name: true } },
            },
          },
        },
      })
      .then((rows) =>
        rows.map((u) => ({
          ...u,
          chambers: u.chambers.map((c) => c.chamber),
        }))
      );
  }

  async create(actor: User, dto: CreateUserDto) {
    if (dto.role === Role.SUPER_ADMIN && actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException("Only SUPER_ADMIN can create SUPER_ADMIN");
    }

    const passwordHash = dto.password ? await bcrypt.hash(dto.password, 10) : null;
    const chamberIds = [...new Set(dto.chamberIds || [])];

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName: dto.fullName,
          role: dto.role,
          email: dto.email,
          phone: dto.phone,
          bmdcNumber: dto.bmdcNumber,
          specialty: dto.specialty?.trim() || "general",
          passwordHash,
          isActive: dto.isActive ?? true,
        },
      });
      if (chamberIds.length) {
        const found = await tx.chamber.findMany({
          where: { id: { in: chamberIds } },
          select: { id: true },
        });
        if (found.length !== chamberIds.length) {
          throw new BadRequestException("One or more chamberIds are invalid");
        }
        await tx.userChamber.createMany({
          data: chamberIds.map((chamberId) => ({ userId: created.id, chamberId })),
          skipDuplicates: true,
        });
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "user.create",
          entityType: "User",
          entityId: created.id,
          meta: { role: created.role, chamberIds },
        },
      });
      return created;
    });

    const { passwordHash: _, ...safe } = user;
    const chambers = await this.prisma.userChamber.findMany({
      where: { userId: user.id },
      select: { chamber: { select: { id: true, name: true } } },
    });
    return { ...safe, chambers: chambers.map((c) => c.chamber) };
  }

  async update(actor: User, id: string, dto: UpdateUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("User not found");

    if (existing.role === Role.SUPER_ADMIN && actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException("Cannot modify SUPER_ADMIN");
    }
    if (dto.role === Role.SUPER_ADMIN && actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException("Only SUPER_ADMIN can assign SUPER_ADMIN");
    }

    const passwordHash = dto.password ? await bcrypt.hash(dto.password, 10) : undefined;
    const chamberIds =
      dto.chamberIds === undefined ? undefined : [...new Set(dto.chamberIds)];

    const user = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          fullName: dto.fullName,
          role: dto.role,
          email: dto.email,
          phone: dto.phone,
          bmdcNumber: dto.bmdcNumber,
          specialty: dto.specialty?.trim() || undefined,
          isActive: dto.isActive,
          ...(passwordHash ? { passwordHash } : {}),
        },
      });
      if (chamberIds !== undefined) {
        const found = await tx.chamber.findMany({
          where: { id: { in: chamberIds } },
          select: { id: true },
        });
        if (found.length !== chamberIds.length) {
          throw new BadRequestException("One or more chamberIds are invalid");
        }
        await tx.userChamber.deleteMany({ where: { userId: id } });
        if (chamberIds.length) {
          await tx.userChamber.createMany({
            data: chamberIds.map((chamberId) => ({ userId: id, chamberId })),
            skipDuplicates: true,
          });
        }
      }
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "user.update",
          entityType: "User",
          entityId: updated.id,
          meta: {
            fields: Object.keys(dto),
            ...(chamberIds !== undefined ? { chamberIds } : {}),
          },
        },
      });
      return updated;
    });

    const { passwordHash: _, ...safe } = user;
    const chambers = await this.prisma.userChamber.findMany({
      where: { userId: user.id },
      select: { chamber: { select: { id: true, name: true } } },
    });
    return { ...safe, chambers: chambers.map((c) => c.chamber) };
  }
}
