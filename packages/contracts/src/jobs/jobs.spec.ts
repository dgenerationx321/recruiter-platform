import {
  clientJobStatus,
  CreateClientJobRequestSchema,
  htmlToText,
  ListInternalJobsQuerySchema,
  ScreeningQuestionInputSchema,
  UpdateInternalJobRequestSchema,
} from './jobs';

const JD = '<p>We are hiring a backend engineer to build payment APIs in Java and Spring Boot.</p>';

const valid = {
  title: 'Senior Java Developer',
  description: JD,
  minExpMonths: 48,
  maxExpMonths: 96,
  minCtcPaise: 1_800_000_00,
  maxCtcPaise: 2_800_000_00,
  workMode: 'hybrid',
  skills: [{ skillId: '12', isMustHave: true }],
  locationIds: ['40'],
};

const issues = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path.join('.')) ?? [];

describe('CreateClientJobRequestSchema', () => {
  it('accepts a complete requisition and fills defaults', () => {
    const job = CreateClientJobRequestSchema.parse(valid);
    expect(job).toMatchObject({
      openings: 1,
      employmentType: 'full_time',
      visibility: 'public',
      questions: [],
      closesAt: null,
    });
    expect(job.skills[0]).toEqual({ skillId: '12', isMustHave: true, weight: 3 });
  });

  it('rejects inverted experience and CTC ranges', () => {
    const result = CreateClientJobRequestSchema.safeParse({
      ...valid,
      minExpMonths: 60,
      maxExpMonths: 24,
      minCtcPaise: 500,
      maxCtcPaise: 100,
    });
    expect(issues(result)).toEqual(expect.arrayContaining(['maxExpMonths', 'maxCtcPaise']));
  });

  it('needs a location unless the job is remote', () => {
    expect(issues(CreateClientJobRequestSchema.safeParse({ ...valid, locationIds: [] }))).toContain(
      'locationIds',
    );
    expect(
      CreateClientJobRequestSchema.safeParse({ ...valid, locationIds: [], workMode: 'remote' })
        .success,
    ).toBe(true);
  });

  it('needs a real description, not just markup', () => {
    const result = CreateClientJobRequestSchema.safeParse({
      ...valid,
      description: '<p><strong>TBD</strong></p>',
    });
    expect(issues(result)).toContain('description');
  });

  it('does not let clients hide a job from the job board', () => {
    expect(
      CreateClientJobRequestSchema.safeParse({ ...valid, visibility: 'internal' }).success,
    ).toBe(false);
  });

  it('refuses the same skill twice', () => {
    const result = CreateClientJobRequestSchema.safeParse({
      ...valid,
      skills: [{ skillId: '12' }, { skillId: '12' }],
    });
    expect(issues(result)).toContain('skills');
  });
});

describe('UpdateInternalJobRequestSchema', () => {
  it('checks ranges only when both ends are sent', () => {
    expect(UpdateInternalJobRequestSchema.safeParse({ version: 1, maxExpMonths: 12 }).success).toBe(
      true,
    );
  });
});

describe('ScreeningQuestionInputSchema', () => {
  const parse = (q: Record<string, unknown>) =>
    ScreeningQuestionInputSchema.safeParse({ prompt: 'Can you join within 30 days?', ...q });

  it('accepts a yes/no knockout', () => {
    expect(parse({ type: 'yes_no', isKnockout: true, expectedAnswer: 'yes' }).success).toBe(true);
  });

  it('needs the expected answer of a knockout to fit the type', () => {
    expect(issues(parse({ type: 'yes_no', isKnockout: true, expectedAnswer: 'maybe' }))).toEqual([
      'expectedAnswer',
    ]);
    expect(issues(parse({ type: 'number', isKnockout: true, expectedAnswer: 'two' }))).toEqual([
      'expectedAnswer',
    ]);
    expect(issues(parse({ type: 'text', isKnockout: true }))).toContain('isKnockout');
  });

  it('needs two distinct choices and accepted answers among them', () => {
    expect(issues(parse({ type: 'choice', options: ['Pune'] }))).toEqual(['options']);
    expect(
      issues(
        parse({
          type: 'choice',
          options: ['Pune', 'Mumbai'],
          isKnockout: true,
          expectedAnswer: ['Delhi'],
        }),
      ),
    ).toEqual(['expectedAnswer']);
    expect(
      parse({
        type: 'choice',
        options: ['Pune', 'Mumbai'],
        isKnockout: true,
        expectedAnswer: ['Pune'],
      }).success,
    ).toBe(true);
  });
});

describe('ListInternalJobsQuerySchema', () => {
  it('reads a comma-separated status filter', () => {
    expect(ListInternalJobsQuerySchema.parse({ status: 'live, on_hold' }).status).toEqual([
      'live',
      'on_hold',
    ]);
    expect(ListInternalJobsQuerySchema.safeParse({ status: 'live,open' }).success).toBe(false);
  });
});

describe('helpers', () => {
  it('shows Filled and Cancelled to clients as Closed', () => {
    expect(clientJobStatus('filled')).toBe('closed');
    expect(clientJobStatus('cancelled')).toBe('closed');
    expect(clientJobStatus('on_hold')).toBe('on_hold');
  });

  it('extracts text from HTML', () => {
    expect(htmlToText('<p>Hello&nbsp;<b>world</b></p><ul><li>One</li><li>Two</li></ul>')).toBe(
      'Hello world\nOne\nTwo',
    );
  });
});
