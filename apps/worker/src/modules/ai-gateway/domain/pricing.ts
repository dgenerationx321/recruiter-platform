/**
 * US dollars per million tokens (input, output), first-party API rates for prompts up to the
 * model's standard tier. Unknown models are logged at zero cost and show up in the spend report
 * as such, rather than failing the call.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-opus-5-5': { input: 4, output: 20 },
};

/** Cost of one call in millionths of a dollar (integer, for the ai_runs ledger). */
export function costMicroUsd(model: string, inputTokens: number, outputTokens: number): number {
  const price = PRICES[model];
  if (!price) return 0;
  // $/MTok × tokens = micro-dollars.
  return Math.round(price.input * inputTokens + price.output * outputTokens);
}
