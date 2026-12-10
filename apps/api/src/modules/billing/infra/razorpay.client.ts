import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { ApiEnv } from '../../../config/env';

export class RazorpayError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'RazorpayError';
  }
}

export interface CreatedLink {
  id: string;
  url: string;
}

/**
 * Razorpay payment links over HTTPS (Basic auth with the key id and secret). Webhooks are
 * trusted only with a valid `X-Razorpay-Signature` (HMAC-SHA256 of the raw body).
 */
@Injectable()
export class RazorpayClient {
  constructor(@InjectEnv() private readonly env: ApiEnv) {}

  get enabled(): boolean {
    return Boolean(
      this.env.RAZORPAY_KEY_ID && this.env.RAZORPAY_KEY_SECRET && this.env.RAZORPAY_WEBHOOK_SECRET,
    );
  }

  async createLink(input: {
    amountPaise: number;
    referenceId: string;
    description: string;
    customer: { name: string; email: string | null };
    expireBy: Date;
  }): Promise<CreatedLink> {
    const res = (await this.call('POST', '/v1/payment_links', {
      amount: input.amountPaise,
      currency: 'INR',
      accept_partial: false,
      reference_id: input.referenceId.slice(0, 40),
      description: input.description.slice(0, 2048),
      customer: {
        name: input.customer.name,
        ...(input.customer.email ? { email: input.customer.email } : {}),
      },
      notify: { sms: false, email: Boolean(input.customer.email) },
      reminder_enable: true,
      expire_by: Math.floor(input.expireBy.getTime() / 1000),
    })) as { id: string; short_url: string };
    return { id: res.id, url: res.short_url };
  }

  async cancelLink(id: string): Promise<void> {
    await this.call('POST', `/v1/payment_links/${encodeURIComponent(id)}/cancel`).catch(
      () => undefined,
    );
  }

  /** Constant-time check of the webhook signature against the exact bytes received. */
  verifyWebhook(raw: Buffer, signature: string | undefined): boolean {
    const secret = this.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signature) return false;
    const expected = createHmac('sha256', secret).update(raw).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private async call(method: string, path: string, body?: unknown): Promise<unknown> {
    const base = this.env.RAZORPAY_API_URL ?? 'https://api.razorpay.com';
    const auth = Buffer.from(
      `${this.env.RAZORPAY_KEY_ID ?? ''}:${this.env.RAZORPAY_KEY_SECRET ?? ''}`,
    ).toString('base64');
    let res: Response;
    try {
      res = await fetch(new URL(path, base), {
        method,
        headers: {
          authorization: `Basic ${auth}`,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      throw new RazorpayError(
        `Razorpay is not reachable: ${error instanceof Error ? error.message : 'error'}`,
        null,
      );
    }
    const json = (await res.json().catch(() => ({}))) as {
      error?: { description?: string };
    };
    if (!res.ok) {
      throw new RazorpayError(
        json.error?.description ?? `Razorpay request failed (${res.status})`,
        res.status,
      );
    }
    return json;
  }
}
