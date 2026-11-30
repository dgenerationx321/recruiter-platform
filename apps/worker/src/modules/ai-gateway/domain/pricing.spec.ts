import { costMicroUsd } from './pricing';

describe('costMicroUsd', () => {
  it('prices a Haiku call in micro-dollars', () => {
    // 10,000 in × $0.10/M + 2,000 out × $0.50/M = $0.002
    expect(costMicroUsd('claude-haiku-5-5', 10_000, 2_000)).toBe(2_000);
  });

  it('logs unknown models at zero rather than failing', () => {
    expect(costMicroUsd('unknown-model', 10_000, 2_000)).toBe(0);
  });
});
