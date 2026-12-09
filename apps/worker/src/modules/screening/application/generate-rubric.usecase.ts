import { Injectable } from '@nestjs/common';
import { cleanRubric, GeneratedRubricSchema } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { AiGateway } from '../../ai-gateway';
import {
  RUBRIC_PROMPT_VERSION,
  RUBRIC_SYSTEM_PROMPT,
  rubricUserMessage,
} from '../domain/rubric-prompt';
import { rulesRubric } from '../domain/rubric-rules';
import { RubricRepository } from '../infra/rubric-repository';

export type RubricOutcome = 'created' | 'replaced' | 'kept' | 'missing';

/** Characters of JD text sent to the model; long JDs repeat themselves. */
const MAX_JD_CHARS = 12_000;

/**
 * Drafts a job's scoring rubric from its JD (docs/prd.md §6.2 step 1). A rubric our team has
 * edited or locked is left alone; generation never overwrites people's work.
 */
@Injectable()
export class GenerateRubricUseCase {
  constructor(
    private readonly repository: RubricRepository,
    private readonly ai: AiGateway,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  async execute(jobId: string): Promise<RubricOutcome> {
    const job = await this.repository.loadJob(jobId);
    if (!job) return 'missing';
    if (job.rubric && (job.rubric.source !== 'ai' || job.rubric.status !== 'draft')) return 'kept';

    const { output } = await this.ai.structured({
      feature: 'rubric_generate',
      promptVersion: RUBRIC_PROMPT_VERSION,
      model: this.env.AI_SCREENING_MODEL,
      system: RUBRIC_SYSTEM_PROMPT,
      input: rubricUserMessage({ ...job, description: job.description.slice(0, MAX_JD_CHARS) }),
      schema: GeneratedRubricSchema,
      maxTokens: 3_000,
      entity: { type: 'job', id: job.id },
      rules: () => rulesRubric(job),
    });
    return this.repository.saveGenerated(job.id, job.orgId, cleanRubric(output.criteria));
  }
}
