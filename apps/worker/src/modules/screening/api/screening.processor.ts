import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import { AiError } from '../../ai-gateway';
import { type VoiceOutcome, VoiceInterviewUseCase } from '../application/voice-interview.usecase';
import {
  GenerateResumeHelpUseCase,
  type ResumeHelpOutcome,
} from '../application/generate-resume-help.usecase';
import { GenerateJdUseCase, type JdOutcome } from '../application/generate-jd.usecase';
import { GenerateRubricUseCase, type RubricOutcome } from '../application/generate-rubric.usecase';
import {
  type PreScreenOutcome,
  SummarisePreScreenUseCase,
} from '../application/summarise-prescreen.usecase';
import {
  ScoreApplicationUseCase,
  type ScoreOutcome,
} from '../application/score-application.usecase';

type ScreeningEvent =
  | OutboxJobData<'job.published'>
  | OutboxJobData<'rubric.requested'>
  | OutboxJobData<'application.created'>
  | OutboxJobData<'screening.requested'>
  | OutboxJobData<'jd.requested'>
  | OutboxJobData<'prescreen.completed'>
  | OutboxJobData<'resume_help.requested'>
  | OutboxJobData<'voice.answer_uploaded'>
  | OutboxJobData<'voice.completed'>;

/**
 * Consumer for the screening queue: rubrics from JDs and application scores. Model calls are
 * slow and rate-limited, so concurrency stays low. A score that cannot be produced after the
 * last try is marked for a person to review (docs/prd.md §6.3).
 */
@Processor(QUEUES.screening, { concurrency: 3 })
export class ScreeningProcessor extends WorkerHost {
  private readonly logger = new Logger(ScreeningProcessor.name);

  constructor(
    private readonly generateRubric: GenerateRubricUseCase,
    private readonly scoreApplication: ScoreApplicationUseCase,
    private readonly generateJd: GenerateJdUseCase,
    private readonly summarisePreScreen: SummarisePreScreenUseCase,
    private readonly generateResumeHelp: GenerateResumeHelpUseCase,
    private readonly voice: VoiceInterviewUseCase,
  ) {
    super();
  }

  async process(
    job: Job<ScreeningEvent>,
  ): Promise<
    | RubricOutcome
    | ScoreOutcome
    | JdOutcome
    | PreScreenOutcome
    | ResumeHelpOutcome
    | VoiceOutcome
    | 'needs_review'
  > {
    const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
    return RequestContext.run({ requestId }, async () => {
      const data = job.data;
      switch (data.eventType) {
        case 'job.published':
        case 'rubric.requested': {
          const outcome = await this.generateRubric.execute(data.payload.jobId);
          this.logger.log({ requestId, jobId: data.payload.jobId, outcome }, 'Rubric processed');
          return outcome;
        }
        case 'application.created':
        case 'screening.requested': {
          const { applicationId } = data.payload;
          try {
            const outcome = await this.scoreApplication.execute(applicationId);
            this.logger.log({ requestId, applicationId, outcome }, 'Application screened');
            return outcome;
          } catch (error) {
            const lastTry = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
            if (lastTry || (error instanceof AiError && !error.retryable)) {
              this.logger.warn({ requestId, applicationId, err: error }, 'Screening gave up');
              await this.scoreApplication.giveUp(
                applicationId,
                error instanceof Error ? error.message : String(error),
              );
              return 'needs_review';
            }
            throw error;
          }
        }
        case 'jd.requested':
          return this.generateJd.execute(data.payload.draftId);
        case 'voice.answer_uploaded':
          return this.voice.answerUploaded(data.payload.answerId);
        case 'voice.completed':
          return this.voice.completed(data.payload.voiceInterviewId);
        case 'resume_help.requested':
          return this.generateResumeHelp.execute(data.payload.helpId);
        case 'prescreen.completed':
          return this.summarisePreScreen.execute(data.payload.preScreenId);
        default:
          throw new Error(`No handler for ${String((data as { eventType: string }).eventType)}`);
      }
    });
  }
}
