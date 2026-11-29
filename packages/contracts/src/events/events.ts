import { z } from 'zod';

/**
 * Domain events published through the outbox (docs/lld-api.md §11.5). Payloads carry IDs and a
 * version only, never PII; consumers load what they need.
 */
export const EventSchemas = {
  'auth.otp_requested': z.object({ v: z.literal(1), challengeId: z.string() }),
  'auth.password_reset_requested': z.object({ v: z.literal(1), challengeId: z.string() }),
  'iam.user_invited': z.object({ v: z.literal(1), challengeId: z.string() }),
} as const;

export type EventType = keyof typeof EventSchemas;
export type EventPayload<T extends EventType> = z.infer<(typeof EventSchemas)[T]>;

/** BullMQ queue names. Each has its own concurrency and retry policy in the worker. */
export const QUEUES = {
  notifications: 'notifications',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Which queue each event goes to. Adding an event without a route is a compile error. */
export const EVENT_ROUTES: Record<EventType, QueueName> = {
  'auth.otp_requested': QUEUES.notifications,
  'auth.password_reset_requested': QUEUES.notifications,
  'iam.user_invited': QUEUES.notifications,
};

/** The BullMQ job data for an outbox event. */
export interface OutboxJobData<T extends EventType = EventType> {
  outboxId: string;
  eventType: T;
  aggregateType: string;
  aggregateId: string;
  payload: EventPayload<T>;
  requestId?: string;
}
