import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type EventType, type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import { IndexJobUseCase, type IndexResult } from '../application/index-job.usecase';

const JOB_EVENTS = new Set<EventType>([
  'job.submitted_for_approval',
  'job.published',
  'job.status_changed',
  'job.updated',
]);

/** Consumer for the search-index queue (docs/lld-api.md §11.6: concurrency 20, 5 tries). */
@Processor(QUEUES.searchIndex, { concurrency: 20 })
export class SearchIndexProcessor extends WorkerHost {
  private readonly logger = new Logger(SearchIndexProcessor.name);

  constructor(private readonly indexJob: IndexJobUseCase) {
    super();
  }

  async process(job: Job<OutboxJobData>): Promise<IndexResult> {
    const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
    return RequestContext.run({ requestId }, async () => {
      if (!JOB_EVENTS.has(job.data.eventType)) {
        throw new Error(`No handler for ${job.data.eventType}`);
      }
      const result = await this.indexJob.execute(job.data.aggregateId);
      this.logger.debug(
        { requestId, event: job.data.eventType, jobId: job.data.aggregateId, result },
        'Job indexed',
      );
      return result;
    });
  }
}
