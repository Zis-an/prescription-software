import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Role } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { BmdcService } from "./bmdc.service";
import { LoginDto } from "./dto/login.dto";
import { OtpService } from "./otp.service";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly otp: OtpService,
    private readonly bmdc: BmdcService
  ) {}

  requestOtp(phone: string, emailHint?: string) {
    return this.otp.requestOtp(phone, { purpose: "login", emailHint });
  }

  listOtpLogs(opts: { take?: number; phone?: string; q?: string }) {
    return this.otp.listLogs(opts);
  }

  authStatus() {
    return {
      otp: this.otp.status(),
      bmdc: this.bmdc.status(),
    };
  }

  async verifyBmdcPublic(bmdc: string, phone?: string) {
    let expected: string | null | undefined;
    if (phone) {
      const normalized = this.otp.normalizePhone(phone);
      const user = await this.prisma.user.findFirst({
        where: {
          OR: [{ phone }, { phone: normalized }],
          role: Role.DOCTOR,
        },
      });
      expected = user?.bmdcNumber;
    }
    return this.bmdc.verify(bmdc, expected);
  }

  async login(dto: LoginDto) {
    const phoneNormalized = dto.phone ? this.otp.normalizePhone(dto.phone) : undefined;

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          dto.email ? { email: dto.email } : undefined,
          dto.phone ? { phone: dto.phone } : undefined,
          phoneNormalized ? { phone: phoneNormalized } : undefined,
        ].filter(Boolean) as { email?: string; phone?: string }[],
        isActive: true,
      },
    });

    if (!user) throw new UnauthorizedException("Invalid credentials");

    if (dto.otp) {
      const phoneForOtp = dto.phone || user.phone || "";
      if (!this.otp.verify(phoneForOtp, dto.otp)) {
        throw new UnauthorizedException("Invalid or expired OTP");
      }

      // Doctors must present a BMDC that matches file + verification mode
      if (user.role === Role.DOCTOR) {
        const bmdcInput = dto.bmdc || user.bmdcNumber || "";
        const check = await this.bmdc.verify(bmdcInput, user.bmdcNumber);
        if (!check.ok) {
          throw new UnauthorizedException(check.reason || "BMDC verification failed");
        }
        if (!user.bmdcVerifiedAt) {
          await this.prisma.user.update({
            where: { id: user.id },
            data: {
              bmdcNumber: check.normalized || user.bmdcNumber,
              bmdcVerifiedAt: new Date(),
            },
          });
          user.bmdcVerifiedAt = new Date();
          if (check.normalized) user.bmdcNumber = check.normalized;
        }
      }
    } else if (dto.password) {
      if (!user.passwordHash || !(await bcrypt.compare(dto.password, user.passwordHash))) {
        throw new UnauthorizedException("Invalid credentials");
      }
    } else {
      throw new UnauthorizedException("Password or OTP required");
    }

    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
        bmdcNumber: user.bmdcNumber,
        bmdcVerifiedAt: user.bmdcVerifiedAt,
      },
      auth: this.authStatus(),
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { chambers: { include: { chamber: true } } },
    });
    if (!user) throw new UnauthorizedException();
    const { passwordHash: _, ...safe } = user;
    return safe;
  }
}
