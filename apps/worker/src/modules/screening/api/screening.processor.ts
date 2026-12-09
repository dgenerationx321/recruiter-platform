import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import { GenerateRubricUseCase, type RubricOutcome } from '../application/generate-rubric.usecase';

type ScreeningEvent = OutboxJobData<'job.published'> | OutboxJobData<'rubric.requested'>;

/**
 * Consumer for the screening queue: rubrics now, application scoring in phase 6b. Model calls
 * are slow and rate-limited, so concurrency stays low.
 */
@Processor(QUEUES.screening, { concurrency: 3 })
export class ScreeningProcessor extends WorkerHost {
  private readonly logger = new Logger(ScreeningProcessor.name);

  constructor(private readonly generateRubric: GenerateRubricUseCase) {
    super();
  }

  async process(job: Job<ScreeningEvent>): Promise<RubricOutcome> {
    const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
    return RequestContext.run({ requestId }, async () => {
      const { eventType, payload } = job.data;
      if (eventType !== 'job.published' && eventType !== 'rubric.requested') {
        throw new Error(`No handler for ${String(eventType)}`);
      }
      const outcome = await this.generateRubric.execute(payload.jobId);
      this.logger.log({ requestId, jobId: payload.jobId, outcome }, 'Rubric processed');
      return outcome;
    });
  }
}
