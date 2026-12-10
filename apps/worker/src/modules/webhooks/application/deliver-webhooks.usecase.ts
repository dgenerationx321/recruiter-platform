import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type EventPayload,
  newId,
  type OutboxJobData,
  WEBHOOK_EVENTS,
  WEBHOOK_LIMITS,
  WEBHOOK_SIGNATURE_HEADER,
  type WebhookEnvelope,
  type WebhookEvent,
  webhookRetryDelayMs,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import type { SecretBox } from '@recruit/server-core';
import { SECRET_BOX } from '../../../infra/infra.module';
import { signWebhook } from '../domain/webhook-security';
import { WebhookPayloads } from '../infra/webhook-payloads';
import { type DeliveryRow, type EndpointRow, WebhookRepository } from '../infra/webhook-repository';
import { WebhookSender } from '../infra/webhook-sender';

export type WebhookOutcome = 'sent' | 'skipped';

const EVENTS = new Set<string>(WEBHOOK_EVENTS);
const isWebhookEvent = (t: string): t is WebhookEvent => EVENTS.has(t);

/** How long a claimed delivery is held while one worker tries it. */
const LEASE_MS = 2 * 60_000;
const SWEEP_BATCH = 50;

/**
 * FR-BD-03, FR-PLT-09: turns domain events into signed webhook deliveries, one per endpoint
 * that picked the event, tries each at once, and retries failures with backoff.
 */
@Injectable()
export class DeliverWebhooksUseCase {
  private readonly logger = new Logger(DeliverWebhooksUseCase.name);

  constructor(
    private readonly repository: WebhookRepository,
    private readonly payloads: WebhookPayloads,
    private readonly sender: WebhookSender,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async handle(job: OutboxJobData): Promise<WebhookOutcome> {
    if (job.eventType === 'webhook.test_requested') {
      const { endpointId } = job.payload as EventPayload<'webhook.test_requested'>;
      const endpoint = await this.repository.endpoint(endpointId);
      if (!endpoint) return 'skipped';
      await this.deliverTo(endpoint, 'ping', `ping:${job.outboxId}`, {
        message: 'This is a test delivery from Recruit Platform.',
        endpoint: { id: endpoint.id, name: endpoint.name },
      });
      return 'sent';
    }
    if (!isWebhookEvent(job.eventType)) return 'skipped';
    const endpoints = await this.repository.endpointsFor(job.eventType);
    if (endpoints.length === 0) return 'skipped';
    const data = await this.payloads.build(
      job.eventType,
      job.payload as EventPayload<WebhookEvent>,
    );
    if (!data) return 'skipped';
    for (const endpoint of endpoints) {
      await this.deliverTo(endpoint, job.eventType, job.outboxId, data);
    }
    return 'sent';
  }

  /** Retries whatever is due; returns how many deliveries were tried. */
  async sweep(now = new Date()): Promise<number> {
    let tried = 0;
    for (const row of await this.repository.dueDeliveries(now, SWEEP_BATCH)) {
      if (!(await this.repository.claim(row, new Date(now.getTime() + LEASE_MS)))) continue;
      const endpoint = await this.repository.endpoint(row.endpointId);
      if (!endpoint?.active) {
        await this.repository.dropped(row);
        continue;
      }
      await this.attempt(endpoint, row);
      tried++;
    }
    return tried;
  }

  private async deliverTo(
    endpoint: EndpointRow,
    type: WebhookEvent | 'ping',
    sourceEventId: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    const id = newId();
    const envelope: WebhookEnvelope = { id, type, createdAt: new Date().toISOString(), data };
    const row = await this.repository.delivery({
      id,
      endpointId: endpoint.id,
      eventType: type,
      sourceEventId,
      body: envelope as unknown as Prisma.InputJsonObject,
    });
    // A rerun of the same job finds the delivery already made; the sweep owns its retries.
    if (row.id !== id || row.status !== 'pending' || row.attempts > 0) return;
    if (!(await this.repository.claim(row, new Date(Date.now() + LEASE_MS)))) return;
    await this.attempt(endpoint, row);
  }

  private async attempt(endpoint: EndpointRow, row: DeliveryRow): Promise<void> {
    const body = JSON.stringify(row.body);
    const timestamp = Math.floor(Date.now() / 1000);
    const secret = this.secretBox.decrypt(endpoint.secretEnc);
    const result = await this.sender.send(
      endpoint.url,
      {
        'content-type': 'application/json',
        'user-agent': 'RecruitPlatform-Webhooks/1.0',
        'recruit-event': row.eventType,
        'recruit-delivery': row.id,
        [WEBHOOK_SIGNATURE_HEADER.toLowerCase()]: signWebhook(secret, timestamp, body),
      },
      body,
    );
    const now = new Date();
    if (result.ok) {
      await this.repository.succeeded(row, result.status ?? 200, now);
      return;
    }
    const tries = row.attempts + 1;
    const next =
      tries >= WEBHOOK_LIMITS.maxAttempts
        ? null
        : new Date(now.getTime() + webhookRetryDelayMs(tries));
    await this.repository.failed(
      row,
      { status: result.status, error: result.error ?? 'Delivery failed' },
      next,
      now,
    );
    this.logger.warn(
      { deliveryId: row.id, endpointId: endpoint.id, tries, error: result.error },
      next ? 'Webhook delivery failed; will retry' : 'Webhook delivery gave up',
    );
  }
}
