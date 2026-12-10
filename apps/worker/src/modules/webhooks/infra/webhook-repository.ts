import { Injectable } from '@nestjs/common';
import type { WebhookEvent } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/infra.module';

export type EndpointRow = Prisma.WebhookEndpointGetPayload<object>;
export type DeliveryRow = Prisma.WebhookDeliveryGetPayload<object>;

/** Endpoints and deliveries, as the sender sees them. */
@Injectable()
export class WebhookRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Live endpoints that picked this event (a handful, so the filter runs here). */
  async endpointsFor(event: WebhookEvent): Promise<EndpointRow[]> {
    const rows = await this.prisma.client.webhookEndpoint.findMany({
      where: { active: true, deletedAt: null },
    });
    return rows.filter((r) => Array.isArray(r.events) && (r.events as string[]).includes(event));
  }

  endpoint(id: string): Promise<EndpointRow | null> {
    return this.prisma.client.webhookEndpoint.findFirst({ where: { id, deletedAt: null } });
  }

  /** The delivery for this endpoint and event, made once however often the job runs. */
  async delivery(data: {
    id: string;
    endpointId: string;
    eventType: string;
    sourceEventId: string;
    body: Prisma.InputJsonObject;
  }): Promise<DeliveryRow> {
    try {
      return await this.prisma.client.webhookDelivery.create({
        data: { ...data, nextAttemptAt: new Date() },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.client.webhookDelivery.findUniqueOrThrow({
          where: {
            endpointId_sourceEventId: {
              endpointId: data.endpointId,
              sourceEventId: data.sourceEventId,
            },
          },
        });
      }
      throw error;
    }
  }

  dueDeliveries(now: Date, limit: number): Promise<DeliveryRow[]> {
    return this.prisma.client.webhookDelivery.findMany({
      where: { status: 'pending', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
    });
  }

  /**
   * Takes a pending delivery for one try: pushes its next attempt out as a lease, so another
   * worker sweeping at the same time skips it.
   */
  async claim(row: DeliveryRow, leaseUntil: Date): Promise<boolean> {
    const { count } = await this.prisma.client.webhookDelivery.updateMany({
      where: { id: row.id, status: 'pending', attempts: row.attempts },
      data: { nextAttemptAt: leaseUntil },
    });
    return count === 1;
  }

  async succeeded(row: DeliveryRow, status: number, at: Date): Promise<void> {
    await this.prisma.client.$transaction([
      this.prisma.client.webhookDelivery.update({
        where: { id: row.id },
        data: {
          status: 'succeeded',
          attempts: row.attempts + 1,
          responseStatus: status,
          error: null,
          deliveredAt: at,
          nextAttemptAt: null,
        },
      }),
      this.prisma.client.webhookEndpoint.update({
        where: { id: row.endpointId },
        data: { failureCount: 0, lastSuccessAt: at },
      }),
    ]);
  }

  async failed(
    row: DeliveryRow,
    result: { status: number | null; error: string },
    next: Date | null,
    at: Date,
  ): Promise<void> {
    await this.prisma.client.$transaction([
      this.prisma.client.webhookDelivery.update({
        where: { id: row.id },
        data: {
          status: next ? 'pending' : 'failed',
          attempts: row.attempts + 1,
          responseStatus: result.status,
          error: result.error.slice(0, 500),
          nextAttemptAt: next,
        },
      }),
      this.prisma.client.webhookEndpoint.update({
        where: { id: row.endpointId },
        data: { failureCount: { increment: 1 }, lastFailureAt: at },
      }),
    ]);
  }

  /** The endpoint was switched off or deleted while this waited. */
  async dropped(row: DeliveryRow): Promise<void> {
    await this.prisma.client.webhookDelivery.update({
      where: { id: row.id },
      data: { status: 'failed', error: 'The webhook was turned off', nextAttemptAt: null },
    });
  }
}
