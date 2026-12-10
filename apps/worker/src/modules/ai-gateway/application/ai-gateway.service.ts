import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { z } from 'zod';
import type { WorkerEnv } from '../../../config/env';
import { PlatformSettings, PrismaService } from '../../../infra/infra.module';
import { AiError, type TokenUsage } from '../domain/ai-errors';
import { costMicroUsd } from '../domain/pricing';
import { AnthropicProvider } from '../infra/anthropic.provider';

export interface StructuredTask<S extends z.ZodType> {
  /** Ledger key, e.g. resume_parse. */
  feature: string;
  promptVersion: string;
  model: string;
  system: string;
  input: string;
  schema: S;
  maxTokens: number;
  entity?: { type: string; id: string };
  /** The local result used when AI_PROVIDER is "rules" (development and tests). */
  rules: () => z.infer<S>;
}

export interface AiResult<T> {
  output: T;
  provider: 'anthropic' | 'rules';
}

/**
 * The one door to AI models (CLAUDE.md: all AI calls go through ai-gateway). Every call is
 * logged to ai_runs with model, prompt version, input hash, tokens and cost, and its output is
 * validated against the caller's Zod schema before anyone uses it.
 */
@Injectable()
export class AiGateway {
  constructor(
    private readonly prisma: PrismaService,
    private readonly anthropic: AnthropicProvider,
    @InjectEnv() private readonly env: WorkerEnv,
    private readonly settings: PlatformSettings,
  ) {}

  /**
   * The provider for this call: the configured one, unless an admin chose rules-only or this
   * month's spend has reached their cap (FR-ADM-08).
   */
  private async provider(): Promise<'anthropic' | 'rules'> {
    if (this.env.AI_PROVIDER === 'rules') return 'rules';
    const ai = await this.settings.ai();
    if (ai.mode === 'rules') return 'rules';
    if (
      ai.monthlySpendCapUsd !== null &&
      (await this.settings.monthSpendUsd()) >= ai.monthlySpendCapUsd
    ) {
      return 'rules';
    }
    return this.env.AI_PROVIDER;
  }

  async structured<S extends z.ZodType>(task: StructuredTask<S>): Promise<AiResult<z.infer<S>>> {
    const provider = await this.provider();
    const model = provider === 'rules' ? 'rules' : task.model;
    const inputHash = createHash('sha256')
      .update(`${model}\n${task.promptVersion}\n${task.system}\n${task.input}`)
      .digest('hex');
    const started = Date.now();
    const log = (entry: {
      status: 'succeeded' | 'failed' | 'invalid_output' | 'refused';
      inputTokens?: number;
      outputTokens?: number;
      error?: string;
    }) =>
      this.prisma.client.aiRun.create({
        data: {
          feature: task.feature,
          provider,
          model,
          promptVersion: task.promptVersion,
          inputHash,
          status: entry.status,
          inputTokens: entry.inputTokens ?? 0,
          outputTokens: entry.outputTokens ?? 0,
          costMicroUsd: costMicroUsd(model, entry.inputTokens ?? 0, entry.outputTokens ?? 0),
          latencyMs: Date.now() - started,
          error: entry.error?.slice(0, 1000) ?? null,
          entityType: task.entity?.type ?? null,
          entityId: task.entity?.id ?? null,
        },
      });

    if (provider === 'rules') {
      const parsed = task.schema.safeParse(task.rules());
      if (!parsed.success) {
        await log({ status: 'invalid_output', error: parsed.error.message });
        const error = new AiError(
          'invalid_output',
          'The rules parser returned an invalid result',
          false,
        );
        error.logged = true;
        throw error;
      }
      await log({ status: 'succeeded' });
      return { output: parsed.data, provider };
    }

    try {
      const result = await this.anthropic.structured({
        model: task.model,
        system: task.system,
        input: task.input,
        schema: task.schema,
        maxTokens: task.maxTokens,
      });
      // The SDK validated the shape; validate again so a schema transform never slips past.
      const parsed = task.schema.safeParse(result.output);
      if (!parsed.success) {
        throw new AiError('invalid_output', 'The response did not match the schema', true, {
          usage: result,
        });
      }
      await log({ status: 'succeeded', ...usageOf(result) });
      return { output: parsed.data, provider };
    } catch (error) {
      if (error instanceof AiError && !error.logged) {
        await log({
          status: error.kind === 'provider_error' ? 'failed' : error.kind,
          ...usageOf(error.usage),
          error: error.message,
        });
        error.logged = true;
      }
      throw error;
    }
  }
}

function usageOf(usage: TokenUsage | undefined): Partial<TokenUsage> {
  return usage ? { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens } : {};
}
