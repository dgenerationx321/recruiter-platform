import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Injectable } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { z } from 'zod';
import type { WorkerEnv } from '../../../config/env';
import { AiError } from '../domain/ai-errors';

export interface ProviderCall<S extends z.ZodType> {
  model: string;
  system: string;
  input: string;
  schema: S;
  maxTokens: number;
}

export interface ProviderResult<T> {
  output: T;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Claude through the official SDK, with structured output: the response must match the Zod
 * schema or the call fails. Low effort suits extraction, which needs little reasoning.
 */
@Injectable()
export class AnthropicProvider {
  private client: Anthropic | undefined;

  constructor(@InjectEnv() private readonly env: WorkerEnv) {}

  async structured<S extends z.ZodType>(
    call: ProviderCall<S>,
  ): Promise<ProviderResult<z.infer<S>>> {
    this.client ??= new Anthropic({ apiKey: this.env.ANTHROPIC_API_KEY, maxRetries: 2 });
    let response;
    try {
      response = await this.client.messages.parse({
        model: call.model,
        max_tokens: call.maxTokens,
        system: call.system,
        messages: [{ role: 'user', content: call.input }],
        output_config: { effort: 'low', format: zodOutputFormat(call.schema) },
      });
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        // 408/409/429 and 5xx (and connection errors, which have no status) can pass on retry.
        const status: number | undefined =
          typeof error.status === 'number' ? error.status : undefined;
        const retryable = status === undefined || status >= 500 || [408, 409, 429].includes(status);
        throw new AiError(
          'provider_error',
          `Anthropic ${status ?? 'connection'}: ${error.message}`,
          retryable,
          {
            cause: error,
          },
        );
      }
      throw new AiError('invalid_output', 'The response did not match the schema', true, {
        cause: error,
      });
    }

    const usage = {
      inputTokens:
        response.usage.input_tokens +
        (response.usage.cache_read_input_tokens ?? 0) +
        (response.usage.cache_creation_input_tokens ?? 0),
      outputTokens: response.usage.output_tokens,
    };
    if (response.stop_reason === 'refusal') {
      throw new AiError('refused', 'The model declined this input', false, { usage });
    }
    if (response.stop_reason === 'max_tokens' || response.parsed_output == null) {
      throw new AiError(
        'invalid_output',
        `No complete answer (stop: ${response.stop_reason ?? 'none'})`,
        true,
        { usage },
      );
    }
    return { output: response.parsed_output, ...usage };
  }
}
