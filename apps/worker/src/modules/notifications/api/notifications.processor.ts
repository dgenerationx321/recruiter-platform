import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import {
  type AuthEvent,
  DeliverAuthMessageUseCase,
  type DeliveryResult,
} from '../application/deliver-auth-message.usecase';
import { DeliverMessageUseCase } from '../application/deliver-message.usecase';
import { ACTIVITY_EVENTS, type ActivityEvent, NotifyUseCase } from '../application/notify.usecase';

const AUTH_EVENTS = new Set<string>([
  'auth.otp_requested',
  'iam.user_invited',
  'auth.password_reset_requested',
] satisfies AuthEvent[]);

/**
 * Events with no message yet: the communications module will email candidates and recruiters
 * about them. Acknowledged so the outbox drains.
 */
const PENDING_EVENTS = new Set<string>(['application.stage_changed', 'screening.completed']);

const ACTIVITY = new Set<string>(ACTIVITY_EVENTS);

function isAuthEvent(data: OutboxJobData): data is OutboxJobData<AuthEvent> {
  return AUTH_EVENTS.has(data.eventType);
}

/**
 * Consumer for the notifications queue. Retries with exponential backoff come from the queue
 * defaults; failed jobs stay in Redis for a week for the dead-letter admin view.
 */
@Processor(QUEUES.notifications, { concurrency: 5 })
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly deliverAuthMessage: DeliverAuthMessageUseCase,
    private readonly notify: NotifyUseCase,
    private readonly deliverMessage: DeliverMessageUseCase,
  ) {
    super();
  }

  async process(job: Job<OutboxJobData>): Promise<DeliveryResult> {
    // Carry the originating request ID into worker logs for end-to-end tracing.
    const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
    const { eventType } = job.data;
    return RequestContext.run({ requestId }, async () => {
      if (isAuthEvent(job.data)) {
        const result = await this.deliverAuthMessage.execute(job.data);
        this.logger.log(
          {
            requestId,
            event: job.data.eventType,
            jobId: job.id,
            attempt: job.attemptsMade + 1,
            result,
          },
          'Notification processed',
        );
        return result;
      }
      if (eventType === 'message.requested') {
        return this.deliverMessage.execute(job.data as OutboxJobData<'message.requested'>);
      }
      if (ACTIVITY.has(eventType)) {
        return this.notify.execute(job.data as OutboxJobData<ActivityEvent>);
      }
      if (PENDING_EVENTS.has(eventType)) return 'skipped';
      throw new Error(`No handler for ${eventType}`);
    });
  }
}
