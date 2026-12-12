import type { NotifyMessage, NotifyProvider, NotifyResult } from "../notify.types";

/**
 * Twilio SMS — activates when TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM are set.
 * No SDK dependency: uses the REST API so the project stays light until you buy credit.
 */
export class TwilioSmsProvider implements NotifyProvider {
  readonly name = "twilio";
  readonly channel = "sms" as const;

  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly from: string
  ) {}

  isConfigured(): boolean {
    return Boolean(this.accountSid && this.authToken && this.from);
  }

  async send(message: NotifyMessage): Promise<NotifyResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: this.name,
        channel: this.channel,
        to: message.to,
        dryRun: true,
        error: "Twilio credentials missing",
      };
    }

    const url = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`;
    const body = new URLSearchParams({
      To: message.to,
      From: this.from,
      Body: message.body,
    });

    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString("base64");
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });

    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (!res.ok) {
      return {
        ok: false,
        provider: this.name,
        channel: this.channel,
        to: message.to,
        dryRun: false,
        error: json.message || `Twilio HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      provider: this.name,
      channel: this.channel,
      to: message.to,
      dryRun: false,
      externalId: json.sid,
    };
  }
}
