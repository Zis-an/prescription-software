import type { NotifyMessage, NotifyProvider, NotifyResult } from "../notify.types";

/**
 * Meta WhatsApp Cloud API — activates when WHATSAPP_META_TOKEN + WHATSAPP_META_PHONE_NUMBER_ID are set.
 * Sends a plain text message (template messages can be added once a BSP template is approved).
 */
export class WhatsAppMetaProvider implements NotifyProvider {
  readonly name = "meta";
  readonly channel = "whatsapp" as const;

  constructor(
    private readonly token: string,
    private readonly phoneNumberId: string
  ) {}

  isConfigured(): boolean {
    return Boolean(this.token && this.phoneNumberId);
  }

  async send(message: NotifyMessage): Promise<NotifyResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: this.name,
        channel: this.channel,
        to: message.to,
        dryRun: true,
        error: "WhatsApp Meta credentials missing",
      };
    }

    const to = message.to.replace(/\D/g, "");
    const url = `https://graph.facebook.com/v19.0/${this.phoneNumberId}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { preview_url: true, body: message.body },
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        ok: false,
        provider: this.name,
        channel: this.channel,
        to: message.to,
        dryRun: false,
        error: json.error?.message || `Meta WA HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      provider: this.name,
      channel: this.channel,
      to: message.to,
      dryRun: false,
      externalId: json.messages?.[0]?.id,
    };
  }
}
