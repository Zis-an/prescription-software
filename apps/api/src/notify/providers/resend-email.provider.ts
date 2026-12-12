import type { NotifyMessage, NotifyProvider, NotifyResult } from "../notify.types";

/**
 * Resend email API — activates when RESEND_API_KEY + EMAIL_FROM are set.
 * No SDK; ready once you buy/credit a Resend (or compatible) account.
 */
export class ResendEmailProvider implements NotifyProvider {
  readonly name = "resend";
  readonly channel = "email" as const;

  constructor(
    private readonly apiKey: string,
    private readonly from: string
  ) {}

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.from);
  }

  async send(message: NotifyMessage): Promise<NotifyResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: this.name,
        channel: this.channel,
        to: message.to,
        dryRun: true,
        error: "Resend credentials missing",
      };
    }

    const subject = message.meta?.subject || "Clinical OS notification";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject,
        text: message.body,
      }),
    });

    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      return {
        ok: false,
        provider: this.name,
        channel: this.channel,
        to: message.to,
        dryRun: false,
        error: json.message || `Resend HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      provider: this.name,
      channel: this.channel,
      to: message.to,
      dryRun: false,
      externalId: json.id,
    };
  }
}
