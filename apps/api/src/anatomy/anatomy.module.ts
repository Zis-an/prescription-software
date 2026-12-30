import { Controller, Get, Module, NotFoundException, Param, Query, Req, ServiceUnavailableException, UseGuards } from "@nestjs/common";
import { Role, type User } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { loadEffectiveOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";

const ATTRIBUTION =
  "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International";

@Controller("anatomy")
@UseGuards(JwtAuthGuard, RolesGuard)
class AnatomyController {
  constructor(private readonly prisma: PrismaService) {}

  private async assertOpen(user: User) {
    if (user.role === Role.SUPER_ADMIN || (user.role === Role.ADMIN && !user.clinicId)) return;
    const controls = await loadEffectiveOrgControls(this.prisma, user);
    if (!controls.anatomy3dEnabled) {
      throw new ServiceUnavailableException("3D anatomy is locked by Super Admin or your clinic plan");
    }
  }

  @Get("summary")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async summary(@Req() req: { user: User }) {
    await this.assertOpen(req.user);
    const [meshCount, structureCount] = await Promise.all([
      this.prisma.anatomyMesh.count(),
      this.prisma.anatomyStructure.count(),
    ]);
    return {
      source: "BodyParts3D 4.0",
      license: "CC BY 4.0",
      attribution: ATTRIBUTION,
      meshCount,
      structureCount,
    };
  }

  @Get("structures")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async structures(
    @Req() req: { user: User },
    @Query("q") q?: string,
    @Query("kit") kit?: string,
    @Query("system") system?: string,
    @Query("tree") tree?: string,
    @Query("take") take?: string
  ) {
    await this.assertOpen(req.user);
    const limit = Math.min(Math.max(Number(take) || 40, 1), 200);
    const query = (q || "").trim();
    return this.prisma.anatomyStructure.findMany({
      where: {
        ...(query
          ? {
              OR: [
                { name: { contains: query, mode: "insensitive" } },
                { conceptId: { contains: query, mode: "insensitive" } },
              ],
            }
          : {}),
        ...(kit ? { kits: { has: kit } } : {}),
        ...(system ? { system } : {}),
        ...(tree ? { tree } : {}),
      },
      orderBy: { name: "asc" },
      take: limit,
    });
  }

  @Get("structures/:id")
  @Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.DOCTOR)
  async structure(@Req() req: { user: User }, @Param("id") id: string) {
    await this.assertOpen(req.user);
    const row = await this.prisma.anatomyStructure.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Anatomy structure not found");
    const meshes = await this.prisma.anatomyMesh.findMany({
      where: { id: { in: row.elementIds } },
    });
    return { ...row, meshes };
  }
}

@Module({ controllers: [AnatomyController] })
export class AnatomyModule {}
