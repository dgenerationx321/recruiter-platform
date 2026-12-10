import { GeneratedJdSchema, jdHtml, JdDraftRequestSchema } from '@recruit/contracts';
import { jdUserMessage } from './jd-prompt';
import { rulesJd } from './jd-rules';

const input = JdDraftRequestSchema.parse({
  title: 'Backend Engineer',
  seniority: 'senior',
  minExpYears: 5,
  maxExpYears: 8,
  skills: ['Java', 'Spring Boot', 'Kafka', 'AWS', 'Docker'],
  location: 'Pune',
  workMode: 'hybrid',
  notes: 'Payments team',
});

describe('JD drafts', () => {
  it('turns the facts into the model message', () => {
    expect(jdUserMessage(input)).toBe(
      [
        'Role: Backend Engineer',
        'Seniority: senior',
        'Experience: 5–8 years',
        'Key skills: Java, Spring Boot, Kafka, AWS, Docker',
        'Location: Pune',
        'Work mode: hybrid',
        'Notes from the hiring team: Payments team',
      ].join('\n'),
    );
  });

  it('writes a valid template draft without AI', () => {
    const jd = rulesJd(input);
    expect(GeneratedJdSchema.safeParse(jd).success).toBe(true);
    expect(jd.mustHave[0]).toBe('5–8 years of relevant experience');
    expect(jd.niceToHave).toEqual(['Exposure to Docker']);
    expect(jd.skills.filter((s) => s.mustHave).map((s) => s.name)).toEqual([
      'Java',
      'Spring Boot',
      'Kafka',
      'AWS',
    ]);
    // Even with almost nothing to go on.
    expect(
      GeneratedJdSchema.safeParse(rulesJd(JdDraftRequestSchema.parse({ title: 'Designer' })))
        .success,
    ).toBe(true);
  });

  it('renders the allow-listed HTML and escapes text', () => {
    const html = jdHtml({
      ...rulesJd(input),
      summary: 'Build <payments> & more for our clients today.',
    });
    expect(html.startsWith('<p>Build &lt;payments&gt; &amp; more')).toBe(true);
    expect(html).toContain('<h3>What you will do</h3><ul><li>');
    expect(html).toContain('<h3>Nice to have</h3>');
  });
});
