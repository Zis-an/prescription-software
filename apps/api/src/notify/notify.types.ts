export type NotifyChannel = "sms" | "whatsapp";

export type SmsProviderName = "console" | "twilio" | "msg91";
export type WhatsAppProviderName = "console" | "meta";

export interface NotifyMessage {
  to: string;
  body: string;
  channel: NotifyChannel;
  /** Optional provider template vars (MSG91 / Meta). */
  meta?: Record<string, string>;
}

export interface NotifyResult {
  ok: boolean;
  provider: string;
  channel: NotifyChannel;
  to: string;
  /** True when message was only logged (no paid gateway credentials). */
  dryRun: boolean;
  externalId?: string;
  error?: string;
}

export interface NotifyProvider {
  readonly name: string;
  readonly channel: NotifyChannel;
  /** False when required credentials are missing — service falls back to console. */
  isConfigured(): boolean;
  send(message: NotifyMessage): Promise<NotifyResult>;
}

export interface NotifyStatus {
  smsProvider: SmsProviderName;
  smsConfigured: boolean;
  whatsappProvider: WhatsAppProviderName;
  whatsappConfigured: boolean;
  patientShareBaseUrl: string;
  mode: "live" | "dry-run";
}
