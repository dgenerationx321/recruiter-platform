import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  newId,
  type UpdateWebhookEndpointRequest,
  WEBHOOK_LIMITS,
  type WebhookDeliveryItem,
  type WebhookDeliveryStatus,
  type WebhookEndpointItem,
  type WebhookEndpointRequest,
  type WebhookEvent,
  type WebhookSecret,
} from '@recruit/contracts';
import { AppError, InjectEnv, RequestContext, type SecretBox } from '@recruit/server-core';
import type { ApiEnv } from '../../../config/env';
import { OutboxService } from '../../../infra/outbox.service';
import { SECRET_BOX } from '../../../infra/tokens';
import { AuditService } from '../../activity-audit';
import { ClientDirectory } from '../../organizations';
import {
  type WebhookDeliveryRow,
  type WebhookEndpointRow,
  WebhooksRepository,
} from '../infra/webhooks.repository';

const DELIVERY_LOG = 50;

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Webhook not found', { status: HttpStatus.NOT_FOUND });

export function toEndpoint(row: WebhookEndpointRow): WebhookEndpointItem {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    events: row.events as WebhookEvent[],
    active: row.active,
    secretHint: row.secretHint,
    failureCount: row.failureCount,
    lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
    lastFailureAt: row.lastFailureAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    version: row.version,
  };
}

function toDelivery(row: WebhookDeliveryRow): WebhookDeliveryItem {
  return {
    id: row.id,
    eventType: row.eventType,
    status: row.status as WebhookDeliveryStatus,
    attempts: row.attempts,
    responseStatus: row.responseStatus,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null,
  };
}

/** A signing secret people can recognise in logs: `whsec_` and 32 random bytes. */
const newSecret = () => `whsec_${randomBytes(32).toString('base64url')}`;

/**
 * FR-BD-03, FR-PLT-09: admins point events at a CRM or partner system. Each endpoint signs its
 * deliveries with its own secret, shown once; the worker sends, retries and logs them.
 */
@Injectable()
export class WebhooksUseCase {
  constructor(
    private readonly repository: WebhooksRepository,
    private readonly clients: ClientDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
    @InjectEnv() private readonly env: ApiEnv,
  ) {}

  async list(): Promise<WebhookEndpointItem[]> {
    return (await this.repository.list(await this.clients.platformOrgId())).map(toEndpoint);
  }

  async create(input: WebhookEndpointRequest): Promise<WebhookSecret> {
    this.checkUrl(input.url);
    const orgId = await this.clients.platformOrgId();
    if ((await this.repository.count(orgId)) >= WEBHOOK_LIMITS.endpoints) {
      throw new AppError('WEBHOOK_LIMIT', `Up to ${WEBHOOK_LIMITS.endpoints} webhooks`, {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
      });
    }
    const { userId } = RequestContext.requireActor();
    const id = newId();
    const secret = newSecret();
    const row = await this.repository.transaction(async (tx) => {
      const created = await tx.webhookEndpoint.create({
        data: {
          id,
          orgId,
          name: input.name,
          url: input.url,
          events: input.events,
          active: input.active,
          secretEnc: this.secretBox.encrypt(secret),
          secretHint: secret.slice(-4),
          createdBy: userId,
          updatedBy: userId,
        },
      });
      await this.audit.record(
        {
          action: 'integrations.webhook.created',
          entityType: 'webhook_endpoint',
          entityId: id,
          orgId,
          after: { name: input.name, url: input.url, events: input.events },
        },
        tx,
      );
      return created;
    });
    return { endpoint: toEndpoint(row), secret };
  }

  async update(id: string, input: UpdateWebhookEndpointRequest): Promise<WebhookEndpointItem> {
    this.checkUrl(input.url);
    const row = await this.load(id);
    const { userId } = RequestContext.requireActor();
    await this.repository.transaction(async (tx) => {
      const { count } = await tx.webhookEndpoint.updateMany({
        where: { id, version: input.version, deletedAt: null },
        data: {
          name: input.name,
          url: input.url,
          events: input.events,
          active: input.active,
          // Turning it back on starts the failure count again.
          ...(input.active && !row.active ? { failureCount: 0 } : {}),
          updatedBy: userId,
          version: { increment: 1 },
        },
      });
      if (count !== 1) {
        throw new AppError(CommonErrorCode.CONFLICT, 'Someone else changed this webhook', {
          status: HttpStatus.CONFLICT,
        });
      }
      await this.audit.record(
        {
          action: 'integrations.webhook.updated',
          entityType: 'webhook_endpoint',
          entityId: id,
          orgId: row.orgId,
          before: { url: row.url, events: row.events, active: row.active },
          after: { url: input.url, events: input.events, active: input.active },
        },
        tx,
      );
    });
    return toEndpoint(await this.load(id));
  }

  async remove(id: string): Promise<void> {
    const row = await this.load(id);
    await this.repository.transaction(async (tx) => {
      await tx.webhookEndpoint.update({
        where: { id },
        data: { deletedAt: new Date(), active: false },
      });
      await this.audit.record(
        {
          action: 'integrations.webhook.deleted',
          entityType: 'webhook_endpoint',
          entityId: id,
          orgId: row.orgId,
          before: { name: row.name, url: row.url },
        },
        tx,
      );
    });
  }

  /** A new secret; the old one stops working at once. */
  async rotate(id: string): Promise<WebhookSecret> {
    const row = await this.load(id);
    const secret = newSecret();
    const updated = await this.repository.transaction(async (tx) => {
      const saved = await tx.webhookEndpoint.update({
        where: { id },
        data: {
          secretEnc: this.secretBox.encrypt(secret),
          secretHint: secret.slice(-4),
          version: { increment: 1 },
          updatedBy: RequestContext.requireActor().userId,
        },
      });
      await this.audit.record(
        {
          action: 'integrations.webhook.secret_rotated',
          entityType: 'webhook_endpoint',
          entityId: id,
          orgId: row.orgId,
        },
        tx,
      );
      return saved;
    });
    return { endpoint: toEndpoint(updated), secret };
  }

  /** Queues a `ping` delivery so an admin can check the receiver end to end. */
  async test(id: string): Promise<void> {
    const row = await this.load(id);
    await this.repository.transaction((tx) =>
      this.outbox.enqueue(tx, {
        type: 'webhook.test_requested',
        aggregateType: 'webhook_endpoint',
        aggregateId: row.id,
        payload: { v: 1, endpointId: row.id },
      }),
    );
  }

  async deliveries(id: string): Promise<WebhookDeliveryItem[]> {
    const row = await this.load(id);
    return (await this.repository.deliveries(row.id, DELIVERY_LOG)).map(toDelivery);
  }

  /** Sends a failed delivery again with the same body and id. */
  async retry(deliveryId: string): Promise<WebhookDeliveryItem> {
    const orgId = await this.clients.platformOrgId();
    const row = await this.repository.findDelivery(deliveryId);
    if (!row || row.endpoint.orgId !== orgId || row.endpoint.deletedAt) throw notFound();
    if (row.status !== 'failed') {
      throw new AppError(CommonErrorCode.CONFLICT, 'Only failed deliveries can be sent again', {
        status: HttpStatus.CONFLICT,
      });
    }
    const saved = await this.repository.transaction(async (tx) => {
      const updated = await tx.webhookDelivery.update({
        where: { id: deliveryId },
        data: { status: 'pending', attempts: 0, nextAttemptAt: new Date(), error: null },
      });
      await this.audit.record(
        {
          action: 'integrations.webhook.delivery_retried',
          entityType: 'webhook_delivery',
          entityId: deliveryId,
          orgId,
        },
        tx,
      );
      return updated;
    });
    return toDelivery(saved);
  }

  private async load(id: string): Promise<WebhookEndpointRow> {
    const row = await this.repository.find(id, await this.clients.platformOrgId());
    if (!row) throw notFound();
    return row;
  }

  /** Production only sends over https; addresses inside our network are refused by the worker. */
  private checkUrl(url: string): void {
    if (this.env.NODE_ENV === 'production' && !url.toLowerCase().startsWith('https://')) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'Use an https:// address', {
        status: HttpStatus.BAD_REQUEST,
        details: { issues: [{ path: 'url', message: 'Use an https:// address' }] },
      });
    }
  }
}
