export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

/**
 * An AI call that did not produce a usable result. `retryable` tells the job whether another
 * attempt can help (rate limits, outages, a malformed answer) or not (a refusal, a bad request).
 * `usage` carries the tokens billed for a call that answered but unusably.
 */
export class AiError extends Error {
  /** Set once the failure is in ai_runs, so it is not logged twice. */
  logged = false;

  constructor(
    readonly kind: 'refused' | 'invalid_output' | 'provider_error',
    message: string,
    readonly retryable: boolean,
    options: { cause?: unknown; usage?: TokenUsage } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'AiError';
    this.usage = options.usage;
  }

  readonly usage: TokenUsage | undefined;
}
