import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import {
  DeliverWebhooksUseCase,
  type WebhookOutcome,
} from '../application/deliver-webhooks.usecase';

/**
 * Consumer for the webhooks queue. A failed send is not a failed job: the delivery row keeps
 * its own retry schedule, so the queue only retries when building the deliveries fails.
 */
@Processor(QUEUES.webhooks, { concurrency: 4 })
export class WebhooksProcessor extends WorkerHost {
  private readonly logger = new Logger(WebhooksProcessor.name);

  constructor(private readonly deliver: DeliverWebhooksUseCase) {
    super();
  }

  async process(job: Job<OutboxJobData>): Promise<WebhookOutcome> {
    const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
    return RequestContext.run({ requestId }, async () => {
      const outcome = await this.deliver.handle(job.data);
      if (outcome === 'sent') {
        this.logger.log({ requestId, eventType: job.data.eventType }, 'Webhooks delivered');
      }
      return outcome;
    });
  }
}
