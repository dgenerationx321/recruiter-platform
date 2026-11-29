import { Injectable, Logger } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';

export const SMS_SENDER = Symbol('SMS_SENDER');

/** Outbound SMS. A DLT-registered Indian provider plugs in here once one is chosen. */
export interface SmsSender {
  send(to: string, text: string): Promise<void>;
}

/**
 * Development stand-in: writes the message to the worker log. Outside production the full
 * text (including codes) is logged so developers can sign in; in production only a masked
 * line is written and a warning says no provider is configured.
 */
@Injectable()
export class LogSmsSender implements SmsSender {
  private readonly logger = new Logger('Sms');

  constructor(@InjectEnv() private readonly env: WorkerEnv) {}

  send(to: string, text: string): Promise<void> {
    const masked = `${to.slice(0, 3)}******${to.slice(-2)}`;
    if (this.env.NODE_ENV === 'production') {
      this.logger.warn(`No SMS provider configured; message to ${masked} was not delivered`);
    } else {
      this.logger.log(`[dev SMS] to ${to}: ${text}`);
    }
    return Promise.resolve();
  }
}
