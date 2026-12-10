import { Injectable, Logger } from '@nestjs/common';
import { GeneratedJdSchema, type JdDraftRequest, JdDraftRequestSchema } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { PrismaService } from '../../../infra/infra.module';
import { AiGateway } from '../../ai-gateway';
import { JD_PROMPT_VERSION, JD_SYSTEM_PROMPT, jdUserMessage } from '../domain/jd-prompt';
import { rulesJd } from '../domain/jd-rules';

export type JdOutcome = 'ready' | 'missing' | 'done';

/**
 * FR-CLI-04: writes a requested JD draft through the AI gateway (logged, schema-checked). When
 * the model cannot produce a valid draft the built-in template stands in, so the person always
 * gets something to edit.
 */
@Injectable()
export class GenerateJdUseCase {
  private readonly logger = new Logger(GenerateJdUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiGateway,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  async execute(draftId: string): Promise<JdOutcome> {
    const draft = await this.prisma.client.jdDraft.findUnique({ where: { id: draftId } });
    if (!draft) return 'missing';
    if (draft.status !== 'pending') return 'done';
    const input: JdDraftRequest = JdDraftRequestSchema.parse(draft.input);
    let mode: 'ai' | 'rules' = 'rules';
    let output = rulesJd(input);
    try {
      const result = await this.ai.structured({
        feature: 'jd_generate',
        promptVersion: JD_PROMPT_VERSION,
        model: this.env.AI_SCREENING_MODEL,
        system: JD_SYSTEM_PROMPT,
        input: jdUserMessage(input),
        schema: GeneratedJdSchema,
        maxTokens: 2_000,
        entity: { type: 'jd_draft', id: draft.id },
        rules: () => rulesJd(input),
      });
      output = result.output;
      mode = result.provider === 'anthropic' ? 'ai' : 'rules';
    } catch (error) {
      this.logger.warn({ draftId, err: error }, 'JD draft fell back to the template');
    }
    await this.prisma.client.jdDraft.update({
      where: { id: draft.id },
      data: { status: 'ready', mode, output, completedAt: new Date() },
    });
    return 'ready';
  }
}
