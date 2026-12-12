import type { NotifyMessage, NotifyProvider, NotifyResult } from "../notify.types";

/**
 * MSG91 (common BD/IN SMS) — activates when MSG91_AUTH_KEY + MSG91_SENDER_ID are set.
 * Uses flow/API v5 send; template id optional via MSG91_TEMPLATE_ID.
 */
export class Msg91SmsProvider implements NotifyProvider {
  readonly name = "msg91";
  readonly channel = "sms" as const;

  constructor(
    private readonly authKey: string,
    private readonly senderId: string,
    private readonly templateId?: string
  ) {}

  isConfigured(): boolean {
    return Boolean(this.authKey && this.senderId);
  }

  async send(message: NotifyMessage): Promise<NotifyResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: this.name,
        channel: this.channel,
        to: message.to,
        dryRun: true,
        error: "MSG91 credentials missing",
      };
    }

    const digits = message.to.replace(/\D/g, "");
    const payload: Record<string, unknown> = {
      sender: this.senderId,
      short_url: "0",
      recipients: [
        {
          mobiles: digits,
          ...(message.meta || {}),
          message: message.body,
        },
      ],
    };
    if (this.templateId) payload.template_id = this.templateId;

    const res = await fetch("https://control.msg91.com/api/v5/flow/", {
      method: "POST",
      headers: {
        authkey: this.authKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    const json = (await res.json().catch(() => ({}))) as {
      type?: string;
      message?: string;
      request_id?: string;
    };
    const ok = res.ok && String(json.type || "").toLowerCase() !== "error";
    if (!ok) {
      return {
        ok: false,
        provider: this.name,
        channel: this.channel,
        to: message.to,
        dryRun: false,
        error: json.message || `MSG91 HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      provider: this.name,
      channel: this.channel,
      to: message.to,
      dryRun: false,
      externalId: json.request_id,
    };
  }
}
