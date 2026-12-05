import { Controller, Get, Module, UseGuards } from "@nestjs/common";
import { Role } from "@prisma/client";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { PrismaService } from "../prisma/prisma.service";

@Controller("ops")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN, Role.ADMIN)
class OpsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("summary")
  async summary() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    let dbOk = true;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbOk = false;
    }

    const [
      users,
      chambers,
      medicines,
      openConflicts,
      signedToday,
      staffWithoutChamber,
    ] = await Promise.all([
      this.prisma.user.count({ where: { isActive: true } }),
      this.prisma.chamber.count(),
      this.prisma.medicine.count(),
      this.prisma.syncConflictCase.count({ where: { status: "open" } }),
      this.prisma.prescription.count({
        where: { signedAt: { gte: startOfDay }, status: "SIGNED" },
      }),
      this.prisma.user.count({
        where: {
          isActive: true,
          role: { in: [Role.DOCTOR, Role.ASSISTANT] },
          chambers: { none: {} },
        },
      }),
    ]);

    return {
      status: dbOk ? "ok" : "degraded",
      db: dbOk,
      ts: new Date().toISOString(),
      counts: {
        activeUsers: users,
        chambers,
        medicines,
        openConflicts,
        signedRxToday: signedToday,
        staffWithoutChamber,
      },
      auth: {
        otpMode: process.env.AUTH_OTP_MODE || "console",
        bmdcVerifyMode: process.env.BMDC_VERIFY_MODE || "format",
      },
      notify: {
        mode: process.env.NOTIFY_MODE || "dry-run",
        smsProvider: process.env.NOTIFY_SMS_PROVIDER || "none",
        whatsappProvider: process.env.NOTIFY_WHATSAPP_PROVIDER || "none",
      },
    };
  }
}

@Module({ controllers: [OpsController] })
export class OpsModule {}
