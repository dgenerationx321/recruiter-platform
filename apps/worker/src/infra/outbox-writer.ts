import { Injectable } from '@nestjs/common';
import { type EventPayload, EventSchemas, type EventType } from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { RequestContext } from '@recruit/server-core';

/**
 * Outbox writes from worker jobs (e.g. "resume parsed"), inside the same transaction as the
 * change they announce. The relay publishes them like the API's events.
 */
@Injectable()
export class OutboxWriter {
  async enqueue<T extends EventType>(
    db: DbClient,
    event: { type: T; aggregateType: string; aggregateId: string; payload: EventPayload<T> },
  ): Promise<void> {
    const payload = EventSchemas[event.type].parse(event.payload) as Prisma.InputJsonObject;
    const requestId = RequestContext.requestId();
    await db.outboxEvent.create({
      data: {
        eventType: event.type,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        payload: requestId ? { ...payload, requestId } : payload,
      },
    });
  }
}
