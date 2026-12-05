import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomInt } from "node:crypto";
import { NotifyService } from "../notify/notify.service";

type OtpEntry = {
  code: string;
  expiresAt: number;
  attempts: number;
  windowStartedAt: number;
  sendCount: number;
  lastSentAt: number;
};

export type OtpMode = "demo" | "live";

/**
 * In-memory OTP store (swap for Redis later).
 * demo mode: issued codes work, and static AUTH_OTP_DEMO_CODE (123456) still accepted.
 * live mode: only issued, unexpired codes (after SMS credit is configured).
 */
@Injectable()
export class OtpService {
  private readonly log = new Logger(OtpService.name);
  private readonly store = new Map<string, OtpEntry>();
  private readonly ttlMs: number;
  private readonly maxAttempts: number;
  private readonly maxSends: number;
  private readonly windowMs: number;

  constructor(
    private readonly config: ConfigService,
    private readonly notify: NotifyService
  ) {
    this.ttlMs = Number(this.config.get("AUTH_OTP_TTL_SEC") || 300) * 1000;
    this.maxAttempts = Number(this.config.get("AUTH_OTP_MAX_ATTEMPTS") || 5);
    this.maxSends = Number(this.config.get("AUTH_OTP_MAX_SENDS") || 5);
    this.windowMs = Number(this.config.get("AUTH_OTP_WINDOW_SEC") || 900) * 1000;
  }

  mode(): OtpMode {
    const m = (this.config.get<string>("AUTH_OTP_MODE") || "demo").toLowerCase();
    return m === "live" ? "live" : "demo";
  }

  demoCode(): string {
    return this.config.get<string>("AUTH_OTP_DEMO_CODE") || "123456";
  }

  normalizePhone(phone: string): string {
    const digits = String(phone || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("880") && digits.length >= 13) return `+${digits}`;
    if (digits.startsWith("0") && digits.length === 11) return `+880${digits.slice(1)}`;
    if (digits.length === 10 && digits.startsWith("1")) return `+880${digits}`;
    if (phone.trim().startsWith("+")) return `+${digits}`;
    return `+${digits}`;
  }

  async requestOtp(rawPhone: string): Promise<{
    ok: boolean;
    phone: string;
    expiresInSec: number;
    mode: OtpMode;
    dryRun: boolean;
    demoHint?: string;
  }> {
    const phone = this.normalizePhone(rawPhone);
    if (!phone || phone.length < 11) {
      throw new BadRequestException("Valid mobile number required");
    }

    const now = Date.now();
    let existing = this.store.get(phone);
    if (existing && now - existing.lastSentAt < 30_000) {
      throw new BadRequestException("Wait 30 seconds before requesting another OTP");
    }
    if (existing && now - existing.windowStartedAt > this.windowMs) {
      existing = undefined;
    }
    if (existing && existing.sendCount >= this.maxSends) {
      throw new BadRequestException("Too many OTP requests — try again later");
    }

    const code = String(randomInt(100000, 999999));
    this.store.set(phone, {
      code,
      expiresAt: now + this.ttlMs,
      attempts: 0,
      windowStartedAt: existing?.windowStartedAt || now,
      sendCount: (existing?.sendCount || 0) + 1,
      lastSentAt: now,
    });

    const body = `Clinical OS login code: ${code}. Valid for ${Math.round(this.ttlMs / 1000)} seconds. Do not share.`;
    const delivery = await this.notify.send({
      to: phone,
      channel: "sms",
      body,
    });

    this.log.log(
      `OTP issued for ${phone} mode=${this.mode()} dryRun=${delivery.dryRun} provider=${delivery.provider}`
    );

    return {
      ok: true,
      phone,
      expiresInSec: Math.round(this.ttlMs / 1000),
      mode: this.mode(),
      dryRun: delivery.dryRun,
      demoHint: this.mode() === "demo" ? `Demo also accepts ${this.demoCode()}` : undefined,
    };
  }

  /**
   * Returns true if OTP is valid. Consumes the issued code on success.
   * In demo mode, AUTH_OTP_DEMO_CODE (default 123456) always works without a prior request.
   */
  verify(rawPhone: string, otp: string): boolean {
    const phone = this.normalizePhone(rawPhone);
    const code = String(otp || "").trim();
    if (!phone || !code) return false;

    if (this.mode() === "demo" && code === this.demoCode()) {
      return true;
    }

    const entry = this.store.get(phone);
    if (!entry) return false;

    if (Date.now() > entry.expiresAt) {
      this.store.delete(phone);
      return false;
    }

    entry.attempts += 1;
    if (entry.attempts > this.maxAttempts) {
      this.store.delete(phone);
      return false;
    }

    if (entry.code !== code) {
      this.store.set(phone, entry);
      return false;
    }

    this.store.delete(phone);
    return true;
  }

  status() {
    return {
      mode: this.mode(),
      ttlSec: Math.round(this.ttlMs / 1000),
      demoCodeAccepted: this.mode() === "demo",
      demoCode: this.mode() === "demo" ? this.demoCode() : undefined,
    };
  }
}
