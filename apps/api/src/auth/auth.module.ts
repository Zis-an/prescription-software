import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { NotifyModule } from "../notify/notify.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { BmdcService } from "./bmdc.service";
import { JwtStrategy } from "./jwt.strategy";
import { OtpService } from "./otp.service";

@Module({
  imports: [
    PassportModule,
    NotifyModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>("JWT_SECRET") || "";
        const nodeEnv = config.get<string>("NODE_ENV") || process.env.NODE_ENV || "development";
        if ((!secret || secret === "dev-secret") && nodeEnv === "production") {
          throw new Error("JWT_SECRET must be set to a strong value in production");
        }
        return {
          secret: secret || "dev-secret",
          signOptions: {
            expiresIn: config.get<string>("JWT_EXPIRES_IN") || "7d",
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, OtpService, BmdcService, JwtStrategy],
  exports: [AuthService, OtpService, BmdcService, JwtModule],
})
export class AuthModule {}
