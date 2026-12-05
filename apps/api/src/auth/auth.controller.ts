import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { User } from "@prisma/client";
import { AuthService } from "./auth.service";
import { LoginDto, RequestOtpDto, VerifyBmdcDto } from "./dto/login.dto";
import { JwtAuthGuard } from "./jwt-auth.guard";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Public: OTP + BMDC mode (demo vs live). */
  @Get("status")
  status() {
    return this.auth.authStatus();
  }

  /** Request SMS OTP (console dry-run until notify provider credentials are set). */
  @Post("otp/request")
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto.phone);
  }

  /** Check BMDC format / on-file match without logging in. */
  @Post("bmdc/verify")
  verifyBmdc(@Body() dto: VerifyBmdcDto) {
    return this.auth.verifyBmdcPublic(dto.bmdc, dto.phone);
  }

  @Post("login")
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  me(@Req() req: { user: User }) {
    return this.auth.me(req.user.id);
  }
}
