import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ConsoleNotifyProvider } from "./providers/console.provider";
import { Msg91SmsProvider } from "./providers/msg91.provider";
import { ResendEmailProvider } from "./providers/resend-email.provider";
import { TwilioSmsProvider } from "./providers/twilio.provider";
import { WhatsAppMetaProvider } from "./providers/whatsapp-meta.provider";
import type {
  EmailProviderName,
  NotifyChannel,
  NotifyMessage,
  NotifyProvider,
  NotifyResult,
  NotifyStatus,
  SmsProviderName,
  WhatsAppProviderName,
} from "./notify.types";

@Injectable()
export class NotifyService {
  private readonly log = new Logger(NotifyService.name);
  private readonly sms: NotifyProvider;
  private readonly whatsapp: NotifyProvider;
  private readonly email: NotifyProvider;
  private readonly smsName: SmsProviderName;
  private readonly waName: WhatsAppProviderName;
  private readonly emailName: EmailProviderName;

  constructor(private readonly config: ConfigService) {
    this.smsName = (this.config.get<string>("NOTIFY_SMS_PROVIDER") ||
      this.config.get<string>("NOTIFY_PROVIDER") ||
      "console") as SmsProviderName;
    this.waName = (this.config.get<string>("NOTIFY_WHATSAPP_PROVIDER") || "console") as WhatsAppProviderName;
    this.emailName = (this.config.get<string>("NOTIFY_EMAIL_PROVIDER") || "console") as EmailProviderName;

    this.sms = this.buildSmsProvider(this.smsName);
    this.whatsapp = this.buildWhatsAppProvider(this.waName);
    this.email = this.buildEmailProvider(this.emailName);

    this.log.log(
      `Notify ready — SMS=${this.sms.name}(configured=${this.sms.isConfigured()}) ` +
        `WA=${this.whatsapp.name}(configured=${this.whatsapp.isConfigured()}) ` +
        `Email=${this.email.name}(configured=${this.email.isConfigured()}) ` +
        `shareBase=${this.patientShareBaseUrl()}`
    );
  }

  status(): NotifyStatus {
    const smsConfigured = this.smsName === "console" ? true : this.sms.isConfigured();
    const whatsappConfigured = this.waName === "console" ? true : this.whatsapp.isConfigured();
    const emailConfigured = this.emailName === "console" ? true : this.email.isConfigured();
    const live =
      (this.smsName !== "console" && this.sms.isConfigured()) ||
      (this.waName !== "console" && this.whatsapp.isConfigured()) ||
      (this.emailName !== "console" && this.email.isConfigured());
    return {
      smsProvider: this.smsName,
      smsConfigured,
      whatsappProvider: this.waName,
      whatsappConfigured,
      emailProvider: this.emailName,
      emailConfigured,
      patientShareBaseUrl: this.patientShareBaseUrl(),
      mode: live ? "live" : "dry-run",
    };
  }

  patientShareBaseUrl(): string {
    return (
      this.config.get<string>("PATIENT_SHARE_BASE_URL") ||
      this.config.get<string>("VITE_PATIENT_URL") ||
      "http://localhost:5175"
    ).replace(/\/$/, "");
  }

  buildShareUrl(shareToken: string): string {
    return `${this.patientShareBaseUrl()}/?token=${encodeURIComponent(shareToken)}`;
  }

  buildShareBody(opts: {
    patientName?: string;
    doctorName?: string;
    verifyCode?: string | null;
    shareToken: string;
  }): string {
    const link = this.buildShareUrl(opts.shareToken);
    const who = opts.patientName ? ` for ${opts.patientName}` : "";
    const doc = opts.doctorName ? ` from ${opts.doctorName}` : "";
    const code = opts.verifyCode ? `\nPharmacy code: ${opts.verifyCode}` : "";
    return `Clinical OS prescription${who}${doc}.\nOpen: ${link}${code}\nKeep this link private.`;
  }

  async send(message: NotifyMessage): Promise<NotifyResult> {
    const provider =
      message.channel === "whatsapp"
        ? this.whatsapp
        : message.channel === "email"
          ? this.email
          : this.sms;
    const effective =
      provider.isConfigured() || provider.name === "console"
        ? provider
        : new ConsoleNotifyProvider(message.channel);

    if (effective !== provider) {
      this.log.warn(
        `${provider.name} not configured — falling back to console dry-run for ${message.channel}`
      );
    }

    const result = await effective.send(message);
    if (!result.ok) {
      this.log.warn(`Notify failed (${result.provider}/${result.channel}): ${result.error}`);
    }
    return result;
  }

  async sendChannels(
    channels: NotifyChannel[],
    base: Omit<NotifyMessage, "channel">
  ): Promise<NotifyResult[]> {
    const unique = [...new Set(channels)];
    const results: NotifyResult[] = [];
    for (const channel of unique) {
      results.push(await this.send({ ...base, channel }));
    }
    return results;
  }

  private buildSmsProvider(name: SmsProviderName): NotifyProvider {
    if (name === "twilio") {
      return new TwilioSmsProvider(
        this.config.get<string>("TWILIO_ACCOUNT_SID") || "",
        this.config.get<string>("TWILIO_AUTH_TOKEN") || "",
        this.config.get<string>("TWILIO_FROM") || this.config.get<string>("SMS_FROM") || ""
      );
    }
    if (name === "msg91") {
      return new Msg91SmsProvider(
        this.config.get<string>("MSG91_AUTH_KEY") || "",
        this.config.get<string>("MSG91_SENDER_ID") || "",
        this.config.get<string>("MSG91_TEMPLATE_ID") || undefined
      );
    }
    return new ConsoleNotifyProvider("sms");
  }

  private buildWhatsAppProvider(name: WhatsAppProviderName): NotifyProvider {
    if (name === "meta") {
      return new WhatsAppMetaProvider(
        this.config.get<string>("WHATSAPP_META_TOKEN") || "",
        this.config.get<string>("WHATSAPP_META_PHONE_NUMBER_ID") || ""
      );
    }
    return new ConsoleNotifyProvider("whatsapp");
  }

  private buildEmailProvider(name: EmailProviderName): NotifyProvider {
    if (name === "resend") {
      return new ResendEmailProvider(
        this.config.get<string>("RESEND_API_KEY") || "",
        this.config.get<string>("EMAIL_FROM") || this.config.get<string>("RESEND_FROM") || ""
      );
    }
    return new ConsoleNotifyProvider("email");
  }
}
