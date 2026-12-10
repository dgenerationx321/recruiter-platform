import { atsMatch, ResumeRewriteSchema } from './resume-help';

describe('atsMatch', () => {
  const job = [
    { name: 'Java', mustHave: true },
    { name: 'Spring Boot', mustHave: true },
    { name: 'Node.js', mustHave: false },
    { name: 'Kafka', mustHave: false },
  ];

  it('counts must-haves double and finds skills in the text', () => {
    const r = atsMatch(job, 'Built services in SpringBoot and nodejs', ['java']);
    expect(r).toEqual({
      score: 83,
      matched: ['Java', 'Spring Boot', 'Node.js'],
      missing: ['Kafka'],
      missingMustHave: [],
    });
  });

  it('lists missing must-haves', () => {
    expect(atsMatch(job, '', ['Kafka'])?.missingMustHave).toEqual(['Java', 'Spring Boot']);
  });

  it('has no score without job skills', () => {
    expect(atsMatch([], 'x', [])).toBeNull();
  });

  it('checks the model output', () => {
    expect(ResumeRewriteSchema.safeParse({ summary: 'short', bullets: [], tips: [] }).success).toBe(
      false,
    );
  });
});
