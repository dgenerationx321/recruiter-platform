import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type EventType, type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import { IndexCandidateUseCase } from '../application/index-candidate.usecase';
import { IndexJobUseCase, type IndexResult } from '../application/index-job.usecase';

const JOB_EVENTS = new Set<EventType>([
  'job.submitted_for_approval',
  'job.published',
  'job.status_changed',
  'job.updated',
]);

const CANDIDATE_EVENTS = new Set<EventType>([
  'candidate.created',
  'candidate.updated',
  'resume.parsed',
]);

/** Consumer for the search-index queue (jobs and candidates) (docs/lld-api.md §11.6: concurrency 20, 5 tries). */
@Processor(QUEUES.searchIndex, { concurrency: 20 })
export class SearchIndexProcessor extends WorkerHost {
  private readonly logger = new Logger(SearchIndexProcessor.name);

  constructor(
    private readonly indexJob: IndexJobUseCase,
    private readonly indexCandidate: IndexCandidateUseCase,
  ) {
    super();
  }

  async process(job: Job<OutboxJobData>): Promise<IndexResult> {
    const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
    return RequestContext.run({ requestId }, async () => {
      const { eventType, aggregateId, payload } = job.data;
      let result: IndexResult;
      if (JOB_EVENTS.has(eventType)) {
        result = await this.indexJob.execute(aggregateId);
      } else if (CANDIDATE_EVENTS.has(eventType)) {
        // resume.parsed is keyed by document; every candidate event names the candidate.
        result = await this.indexCandidate.execute(
          (payload as { candidateId: string }).candidateId,
        );
      } else {
        throw new Error(`No handler for ${eventType}`);
      }
      this.logger.debug({ requestId, event: eventType, id: aggregateId, result }, 'Indexed');
      return result;
    });
  }
}
