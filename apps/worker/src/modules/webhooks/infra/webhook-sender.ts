import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Injectable } from '@nestjs/common';
import { WEBHOOK_LIMITS } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { isPrivateAddress } from '../domain/webhook-security';

export interface SendResult {
  ok: boolean;
  status: number | null;
  error: string | null;
}

/**
 * Posts one webhook body. Redirects are not followed, the reply is cut short, and addresses
 * inside our network are refused unless WEBHOOK_ALLOW_PRIVATE_URLS is on.
 */
@Injectable()
export class WebhookSender {
  constructor(@InjectEnv() private readonly env: WorkerEnv) {}

  async send(url: string, headers: Record<string, string>, body: string): Promise<SendResult> {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return { ok: false, status: null, error: 'The address is not a valid URL' };
    }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') {
      return { ok: false, status: null, error: 'Only http(s) addresses are allowed' };
    }
    if (!this.env.WEBHOOK_ALLOW_PRIVATE_URLS) {
      const host = target.hostname.replace(/^\[|\]$/g, '');
      const addresses = isIP(host)
        ? [host]
        : await lookup(host, { all: true, verbatim: true })
            .then((rows) => rows.map((r) => r.address))
            .catch(() => null);
      if (!addresses || addresses.length === 0) {
        return { ok: false, status: null, error: `Could not find ${host}` };
      }
      if (addresses.some(isPrivateAddress)) {
        return { ok: false, status: null, error: 'Private and internal addresses are not allowed' };
      }
    }
    try {
      const res = await fetch(target, {
        method: 'POST',
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(WEBHOOK_LIMITS.timeoutMs),
      });
      const text = (await res.text().catch(() => '')).slice(0, WEBHOOK_LIMITS.responseChars);
      if (res.status >= 200 && res.status < 300)
        return { ok: true, status: res.status, error: null };
      return {
        ok: false,
        status: res.status,
        error: `The receiver answered ${res.status}${text ? `: ${text}` : ''}`.slice(0, 500),
      };
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      return {
        ok: false,
        status: null,
        error: timedOut
          ? `No answer within ${WEBHOOK_LIMITS.timeoutMs / 1000} seconds`
          : `Could not connect: ${error instanceof Error ? error.message : 'unknown error'}`.slice(
              0,
              500,
            ),
      };
    }
  }
}
