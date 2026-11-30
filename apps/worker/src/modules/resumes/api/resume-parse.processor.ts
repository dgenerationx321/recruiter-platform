import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import { AiError } from '../../ai-gateway';
import { type ParseOutcome, ParseResumeUseCase } from '../application/parse-resume.usecase';

/**
 * Consumer for the resume-parse queue (docs/lld-api.md §11.6: concurrency 10, 3 tries with
 * exponential backoff). When a parse cannot succeed, or the last try fails, the document is
 * marked failed so people know to fill the profile in by hand.
 */
@Processor(QUEUES.resumeParse, { concurrency: 10 })
export class ResumeParseProcessor extends WorkerHost {
  private readonly logger = new Logger(ResumeParseProcessor.name);

  constructor(private readonly parseResume: ParseResumeUseCase) {
    super();
  }

  async process(job: Job<OutboxJobData<'resume.uploaded'>>): Promise<ParseOutcome> {
    const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
    return RequestContext.run({ requestId }, async () => {
      if (job.data.eventType !== 'resume.uploaded') {
        throw new Error(`No handler for ${String(job.data.eventType)}`);
      }
      const { documentId } = job.data.payload;
      try {
        const outcome = await this.parseResume.execute(documentId);
        this.logger.debug({ requestId, documentId, outcome }, 'Resume processed');
        return outcome;
      } catch (error) {
        const lastTry = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        if (lastTry || (error instanceof AiError && !error.retryable)) {
          this.logger.warn({ requestId, documentId, err: error }, 'Resume parse gave up');
          await this.parseResume.giveUp(documentId);
          return 'failed';
        }
        throw error;
      }
    });
  }
}
