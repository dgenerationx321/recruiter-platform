import { Injectable, Logger } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';

export const WHATSAPP_SENDER = Symbol('WHATSAPP_SENDER');

/**
 * Outbound WhatsApp. A WhatsApp Business API provider (approved templates, opt-in) plugs in
 * here once one is chosen; `send` returns the provider's message id.
 */
export interface WhatsAppSender {
  send(to: string, text: string): Promise<string>;
}

/**
 * Development stand-in: writes the message to the worker log. In production it logs a masked
 * line and a warning that no provider is configured; the message counts as sent to the log.
 */
@Injectable()
export class LogWhatsAppSender implements WhatsAppSender {
  private readonly logger = new Logger('WhatsApp');

  constructor(@InjectEnv() private readonly env: WorkerEnv) {}

  send(to: string, text: string): Promise<string> {
    const masked = `${to.slice(0, 3)}******${to.slice(-2)}`;
    if (this.env.NODE_ENV === 'production') {
      this.logger.warn(`No WhatsApp provider configured; message to ${masked} was not delivered`);
    } else {
      this.logger.log(`[dev WhatsApp] to ${to}: ${text}`);
    }
    return Promise.resolve(`log-${Date.now().toString(36)}`);
  }
}
