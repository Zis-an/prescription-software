import { Logger } from "@nestjs/common";
import type { NotifyChannel, NotifyMessage, NotifyProvider, NotifyResult } from "../notify.types";

/** Always available — logs the outbound message so the clinic flow works before buying SMS. */
export class ConsoleNotifyProvider implements NotifyProvider {
  readonly name = "console";
  private readonly log = new Logger("NotifyConsole");

  constructor(readonly channel: NotifyChannel) {}

  isConfigured(): boolean {
    return true;
  }

  async send(message: NotifyMessage): Promise<NotifyResult> {
    const preview = message.body.length > 280 ? `${message.body.slice(0, 277)}…` : message.body;
    this.log.log(`[dry-run ${this.channel}] → ${message.to}\n${preview}`);
    return {
      ok: true,
      provider: this.name,
      channel: this.channel,
      to: message.to,
      dryRun: true,
      externalId: `console-${Date.now()}`,
    };
  }
}
