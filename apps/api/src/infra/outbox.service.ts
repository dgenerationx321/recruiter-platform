import { Injectable } from '@nestjs/common';
import { type EventPayload, EventSchemas, type EventType } from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { RequestContext } from '@recruit/server-core';

export interface OutboxEventInput<T extends EventType> {
  type: T;
  aggregateType: string;
  aggregateId: string;
  payload: EventPayload<T>;
}

/**
 * Transactional outbox (docs/hld.md §9.2). Call `enqueue(tx, ...)` inside the same transaction
 * as the state change; the worker's relay publishes the row to BullMQ. Never publish to a queue
 * directly from a request handler.
 */
@Injectable()
export class OutboxService {
  async enqueue<T extends EventType>(db: DbClient, event: OutboxEventInput<T>): Promise<void> {
    // Validate here so a bad payload fails the request, not a worker hours later.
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
