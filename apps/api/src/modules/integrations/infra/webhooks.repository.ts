import { Injectable } from '@nestjs/common';
import type { Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type WebhookEndpointRow = Prisma.WebhookEndpointGetPayload<object>;
export type WebhookDeliveryRow = Prisma.WebhookDeliveryGetPayload<object>;

/** Webhook endpoints and their delivery log; the worker does the sending. */
@Injectable()
export class WebhooksRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn);
  }

  list(orgId: string): Promise<WebhookEndpointRow[]> {
    return this.prisma.client.webhookEndpoint.findMany({
      where: { orgId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
  }

  count(orgId: string): Promise<number> {
    return this.prisma.client.webhookEndpoint.count({ where: { orgId, deletedAt: null } });
  }

  find(id: string, orgId: string): Promise<WebhookEndpointRow | null> {
    return this.prisma.client.webhookEndpoint.findFirst({ where: { id, orgId, deletedAt: null } });
  }

  deliveries(endpointId: string, limit: number): Promise<WebhookDeliveryRow[]> {
    return this.prisma.client.webhookDelivery.findMany({
      where: { endpointId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  findDelivery(
    id: string,
  ): Promise<(WebhookDeliveryRow & { endpoint: WebhookEndpointRow }) | null> {
    return this.prisma.client.webhookDelivery.findUnique({
      where: { id },
      include: { endpoint: true },
    });
  }
}
