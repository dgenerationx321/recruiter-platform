import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  type CriterionScore,
  finalScore,
  rubricScore,
  scoreBucket,
  ScreeningOutputSchema,
} from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import { PlatformSettings } from '../../../infra/infra.module';
import type { WorkerEnv } from '../../../config/env';
import { AiGateway } from '../../ai-gateway';
import { blindProfile } from '../domain/blind-profile';
import { ruleChecks } from '../domain/rule-checks';
import {
  SCORE_PROMPT_VERSION,
  SCORE_SYSTEM_PROMPT,
  scoreUserMessage,
} from '../domain/score-prompt';
import { rulesScore } from '../domain/score-rules';
import { ScreeningRepository } from '../infra/screening-repository';

export type ScoreOutcome = 'scored' | 'no_rubric' | 'missing' | 'closed';

/**
 * FR-REC-10: scores one application (docs/prd.md §6.2 steps 2–5). Rule checks run in code; the
 * model scores a blind profile against the locked rubric; the parts combine into one score and
 * bucket. AI never rejects or submits anyone: it ranks and explains.
 */
@Injectable()
export class ScoreApplicationUseCase {
  constructor(
    private readonly repository: ScreeningRepository,
    private readonly ai: AiGateway,
    @InjectEnv() private readonly env: WorkerEnv,
    private readonly settings: PlatformSettings,
  ) {}

  async execute(applicationId: string): Promise<ScoreOutcome> {
    const app = await this.repository.load(applicationId);
    if (!app) return 'missing';
    // Closed applications keep their last score; nobody is ranking them.
    if (app.status === 'rejected' || app.status === 'withdrawn') return 'closed';
    if (!app.rubric) {
      await this.repository.markStatus(app, 'no_rubric');
      return 'no_rubric';
    }

    const rules = ruleChecks({
      job: app.job,
      candidate: app.candidate,
      knockoutFailed: app.knockoutFailed,
    });
    const profile = blindProfile(app.candidate);
    const criteria = app.rubric.criteria;
    const { output } = await this.ai.structured({
      feature: 'screening_score',
      promptVersion: SCORE_PROMPT_VERSION,
      model: this.env.AI_SCREENING_MODEL,
      system: SCORE_SYSTEM_PROMPT,
      input: scoreUserMessage(criteria, profile),
      schema: ScreeningOutputSchema,
      maxTokens: 4_000,
      entity: { type: 'application', id: app.id },
      rules: () => rulesScore(criteria, profile),
    });

    // Match the model's answers to the rubric by position, falling back to the label.
    const breakdown: CriterionScore[] = criteria.map((c, i) => {
      const answer =
        output.criteria[i]?.label.toLowerCase() === c.label.toLowerCase()
          ? output.criteria[i]
          : output.criteria.find((o) => o.label.toLowerCase() === c.label.toLowerCase());
      return {
        label: c.label,
        weight: c.weight,
        mustHave: c.mustHave,
        score: answer?.score ?? 0,
        evidence: answer?.evidence ?? null,
      };
    });
    const missingMustHaves = breakdown
      .filter((b) => b.mustHave && b.score <= 1)
      .map((b) => `No clear evidence of must-have: ${b.label}`);
    const rubric = rubricScore(breakdown);
    const total = finalScore({ rubric, rules: rules.score });

    await this.repository.saveScore(app, {
      rubricVersion: app.rubric.version,
      rubricScore: rubric,
      ruleScore: rules.score,
      finalScore: total,
      bucket: scoreBucket(total, await this.settings.ai()),
      breakdown,
      rules: rules.checks,
      summary: output.summary,
      redFlags: [
        ...new Set([
          ...missingMustHaves,
          ...output.redFlags,
          ...(output.injectionSuspected
            ? ['The resume contains text that tries to instruct the AI']
            : []),
        ]),
      ],
      suggestedQuestions: output.suggestedQuestions,
      inputHash: createHash('sha256')
        .update(`${SCORE_PROMPT_VERSION}\n${app.rubric.version}\n${profile}`)
        .digest('hex'),
    });
    return 'scored';
  }

  /** After the last try, a person scores it instead. */
  async giveUp(applicationId: string, reason: string): Promise<void> {
    const app = await this.repository.load(applicationId);
    if (app) await this.repository.markStatus(app, 'needs_review', reason.slice(0, 1000));
  }
}
