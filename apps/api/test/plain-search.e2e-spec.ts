import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Search in plain words (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let client: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    client = await ctx.signIn(
      await ctx.createUser({ roleKey: 'client_admin', userType: 'client', orgId: null }),
      'client',
    );
  });

  afterAll(async () => {
    await ctx.close();
  });

  const interpret = (jar: CookieJar, text: string) =>
    jar.apply(ctx.http().post('/internal/candidates/search/interpret')).send({ text });

  it('turns the PRD example into filters, skills and places', async () => {
    const res = await interpret(
      recruiter,
      'Java devs in Pune, 3–5 yrs, notice under 30 days',
    ).expect(200);
    const java = await ctx.prisma.skill.findFirstOrThrow({ where: { slug: 'java' } });
    const pune = await ctx.prisma.location.findFirstOrThrow({
      where: { name: 'Pune', kind: 'city' },
    });
    expect(res.body.request).toEqual({
      minExpYears: 3,
      maxExpYears: 5,
      maxNoticeDays: 30,
      keywords: '',
      skillIds: [java.id.toString()],
      skillMatch: 'all',
      locationIds: [pune.id.toString()],
    });
    expect(res.body.chips.map((c: { label: string }) => c.label)).toEqual([
      'Java',
      'Pune, Maharashtra',
      'Notice up to 30 days',
      '3–5 years',
    ]);
    // The result runs as a search straight away.
    await recruiter
      .apply(ctx.http().post('/internal/candidates/search'))
      .send(res.body.request)
      .expect(200);
  });

  it('matches multi-word skills and other spellings, and keeps the rest as words', async () => {
    const res = await interpret(
      recruiter,
      'react native and js people in bangalore, payments, remote',
    ).expect(200);
    const names = res.body.chips.map((c: { label: string }) => c.label);
    expect(names).toEqual(
      expect.arrayContaining(['React Native', 'JavaScript', 'Remote', 'Words: payments']),
    );
    expect(names.some((n: string) => n.startsWith('Bengaluru'))).toBe(true);
    expect(res.body.request).toMatchObject({ workModes: ['remote'], keywords: 'payments' });
  });

  it('is for people who can search candidates', async () => {
    await interpret(client, 'java').expect(403);
    await interpret(recruiter, 'x').expect(400);
  });
});
