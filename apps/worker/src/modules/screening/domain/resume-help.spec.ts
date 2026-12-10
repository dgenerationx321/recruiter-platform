import { ResumeRewriteSchema } from '@recruit/contracts';
import { descriptionLines, resumeHelpMessage, rulesResumeHelp } from './resume-help';

const profile = {
  headline: null,
  currentTitle: 'Backend Engineer',
  totalExpMonths: 50,
  summary: null,
  skills: ['Java', 'Spring'],
  experiences: [
    {
      title: 'Backend Engineer',
      company: 'Acme',
      description: '- built payment APIs\n- cut API latency by 40%\n• ok',
    },
    { title: 'Intern', company: 'Beta', description: null },
  ],
};

describe('resume help rules', () => {
  it('splits work descriptions into lines without bullet marks', () => {
    expect(descriptionLines(profile.experiences[0]!.description)).toEqual([
      'built payment APIs',
      'cut API latency by 40%',
    ]);
  });

  it('writes valid help from the facts, never inventing numbers', () => {
    const help = rulesResumeHelp(profile, { title: 'Senior Engineer', skills: [] }, ['Kafka']);
    expect(ResumeRewriteSchema.safeParse(help).success).toBe(true);
    expect(help.summary).toBe(
      'Backend Engineer with 4 years of experience working with Java, Spring. Most recently Backend Engineer at Acme. Looking for a Senior Engineer role.',
    );
    expect(help.bullets).toEqual([
      {
        original: 'built payment APIs',
        improved: 'Built payment APIs [add a number: size, % or time].',
      },
      { original: 'cut API latency by 40%', improved: 'Cut API latency by 40%.' },
    ]);
    expect(help.tips.join(' ')).toContain('This job needs Kafka');
  });

  it('gives the model no personal details, only the work facts', () => {
    const message = resumeHelpMessage(profile, null);
    expect(message).toContain('Current role: Backend Engineer');
    expect(message).toContain('Current summary: (none)');
    expect(message).not.toContain('Target job');
  });
});
