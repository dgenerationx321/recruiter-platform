import { Injectable, Logger } from '@nestjs/common';
import { PreScreenSummarySchema } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { PrismaService } from '../../../infra/infra.module';
import { AiGateway } from '../../ai-gateway';
import {
  PRESCREEN_PROMPT_VERSION,
  PRESCREEN_SYSTEM_PROMPT,
  type PreScreenFacts,
  preScreenUserMessage,
  rulesPreScreenSummary,
} from '../domain/prescreen-summary';

export type PreScreenOutcome = 'summarised' | 'missing' | 'done';

/**
 * v2 pre-screen: a short note on the candidate's chat answers for the recruiter, through the AI
 * gateway (logged, schema-checked). The rules note stands in when the model cannot help.
 */
@Injectable()
export class SummarisePreScreenUseCase {
  private readonly logger = new Logger(SummarisePreScreenUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiGateway,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  async execute(preScreenId: string): Promise<PreScreenOutcome> {
    const pre = await this.prisma.client.preScreen.findUnique({ where: { id: preScreenId } });
    if (!pre) return 'missing';
    if (pre.status !== 'completed' || pre.summary !== null) return 'done';
    const app = await this.prisma.client.application.findUnique({
      where: { id: pre.applicationId },
      select: {
        job: { select: { title: true, questions: { orderBy: { position: 'asc' } } } },
        answers: true,
      },
    });
    if (!app) return 'missing';
    const given = new Map(app.answers.map((a) => [a.questionId.toString(), a]));
    const facts: PreScreenFacts = {
      jobTitle: app.job.title,
      answers: app.job.questions.map((q) => {
        const a = given.get(q.id.toString());
        return {
          prompt: q.prompt,
          answer: a?.answer ?? '',
          mustHave: q.isKnockout,
          passed: a?.passed ?? null,
        };
      }),
    };
    let mode: 'ai' | 'rules' = 'rules';
    let summary = rulesPreScreenSummary(facts);
    try {
      const result = await this.ai.structured({
        feature: 'prescreen_summary',
        promptVersion: PRESCREEN_PROMPT_VERSION,
        model: this.env.AI_SCREENING_MODEL,
        system: PRESCREEN_SYSTEM_PROMPT,
        input: preScreenUserMessage(facts),
        schema: PreScreenSummarySchema,
        maxTokens: 600,
        entity: { type: 'pre_screen', id: pre.id },
        rules: () => rulesPreScreenSummary(facts),
      });
      summary = result.output;
      mode = result.provider === 'anthropic' ? 'ai' : 'rules';
    } catch (error) {
      this.logger.warn({ preScreenId, err: error }, 'Pre-screen summary fell back to the rules');
    }
    // A missed must-have always holds, whatever the model said.
    if (facts.answers.some((a) => a.passed === false))
      summary = { ...summary, recommendation: 'hold' };
    await this.prisma.client.preScreen.update({
      where: { id: pre.id },
      data: { summary, summaryMode: mode },
    });
    return 'summarised';
  }
}
