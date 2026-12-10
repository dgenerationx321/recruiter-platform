import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import {
  EVENT_ROUTES,
  EventSchemas,
  type EventType,
  type OutboxJobData,
  QUEUES,
  type QueueName,
} from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { Queue } from 'bullmq';
import type { WorkerEnv } from '../../../config/env';
import { OutboxRepository, type OutboxRow } from '../infra/outbox.repository';

const BATCH_SIZE = 50;

/**
 * Transactional outbox relay (docs/hld.md §9.2): moves committed events from `outbox_events`
 * to their BullMQ queue. The job id is derived from the outbox id, so a relay crash between
 * enqueue and commit cannot create a second job for the same event.
 */
@Injectable()
export class OutboxRelayService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelayService.name);
  private readonly queues: Record<QueueName, Queue>;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly repository: OutboxRepository,
    @InjectEnv() private readonly env: WorkerEnv,
    @InjectQueue(QUEUES.notifications) notifications: Queue,
    @InjectQueue(QUEUES.searchIndex) searchIndex: Queue,
    @InjectQueue(QUEUES.resumeParse) resumeParse: Queue,
    @InjectQueue(QUEUES.importsExports) importsExports: Queue,
    @InjectQueue(QUEUES.screening) screening: Queue,
    @InjectQueue(QUEUES.webhooks) webhooks: Queue,
    @InjectQueue(QUEUES.calendarSync) calendarSync: Queue,
  ) {
    this.queues = {
      notifications,
      'search-index': searchIndex,
      'resume-parse': resumeParse,
      'imports-exports': importsExports,
      screening,
      webhooks,
      'calendar-sync': calendarSync,
    };
  }

  onApplicationBootstrap(): void {
    this.schedule(0);
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.running;
  }

  /** Relays everything that is due; returns how many events were handled. Exposed for tests. */
  async relayOnce(): Promise<number> {
    let total = 0;
    for (;;) {
      const handled = await this.repository.withDueBatch(BATCH_SIZE, (rows, tx) =>
        this.publish(rows, tx),
      );
      total += handled;
      if (handled < BATCH_SIZE || this.stopped) return total;
    }
  }

  private async publish(rows: OutboxRow[], tx: Parameters<OutboxRepository['markPublished']>[1]) {
    const published: bigint[] = [];
    for (const row of rows) {
      try {
        const eventType = row.eventType as EventType;
        const schema = EventSchemas[eventType];
        if (!schema) throw new Error(`No schema for event type "${row.eventType}"`);
        const raw = row.payload as Record<string, unknown>;
        const data: OutboxJobData = {
          outboxId: row.id.toString(),
          eventType,
          aggregateType: row.aggregateType,
          aggregateId: row.aggregateId,
          payload: schema.parse(raw),
          ...(typeof raw.requestId === 'string' ? { requestId: raw.requestId } : {}),
        };
        // Job ids are per queue, so the same id in each keeps a retry from duplicating.
        for (const queue of EVENT_ROUTES[eventType]) {
          await this.queues[queue].add(eventType, data, { jobId: `outbox-${row.id.toString()}` });
        }
        published.push(row.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Outbox event ${row.id.toString()} (${row.eventType}) not relayed: ${message}`,
        );
        await this.repository.markFailed(row, message, tx);
      }
    }
    await this.repository.markPublished(published, tx);
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.relayOnce()
        .then((count) => {
          if (count > 0) this.logger.debug(`Relayed ${count} outbox event(s)`);
        })
        .catch((error: Error) => this.logger.error(`Outbox relay failed: ${error.message}`))
        .finally(() => this.schedule(this.env.OUTBOX_POLL_MS));
    }, delayMs);
  }
}
