import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Pre-screen chat (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let outsider: CookieJar;
  let appId: string;
  let token: string;
  let q: { notice: string; years: string; city: string; note: string };

  beforeAll(async () => {
    ctx = await TestContext.create();
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Orchid Bank' },
    });
    const jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Credit Analyst',
        description: '<p>Credit.</p>',
        minExpMonths: 0,
        maxExpMonths: 60,
        workMode: 'hybrid',
        employmentType: 'full_time',
        status: 'live',
        visibility: 'public',
        slug: `credit-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
        questions: {
          create: [
            {
              position: 0,
              prompt: 'Can you join within 30 days?',
              type: 'yes_no',
              isKnockout: true,
              expectedAnswer: 'yes',
            },
            {
              position: 1,
              prompt: 'Years in credit analysis?',
              type: 'number',
              isKnockout: true,
              expectedAnswer: '3',
            },
            { position: 2, prompt: 'Preferred city?', type: 'choice', options: ['Mumbai', 'Pune'] },
            {
              position: 3,
              prompt: 'Anything else we should know?',
              type: 'text',
              isRequired: false,
            },
          ],
        },
      },
    });
    const questions = await ctx.prisma.jobScreeningQuestion.findMany({
      where: { jobId },
      orderBy: { position: 'asc' },
    });
    const [notice, years, city, note] = questions.map((x) => x.id.toString());
    q = {
      notice: notice as string,
      years: years as string,
      city: city as string,
      note: note as string,
    };
    const candidateId = newId();
    await ctx.prisma.candidate.create({
      data: {
        id: candidateId,
        orgId: ctx.platformOrgId,
        source: 'manual',
        fullName: 'Meera Iyer',
        email: 'meera@example.com',
      },
    });
    appId = newId();
    await ctx.prisma.application.create({
      data: {
        id: appId,
        orgId: ctx.platformOrgId,
        jobId,
        candidateId,
        clientOrgId,
        source: 'sourced',
        stage: 'new',
        ownerRecruiterId: recruiterUser.id,
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const pub = (path = '') => `/public/prescreen/${token}${path}`;

  it('lets the recruiter send a link, and no one else', async () => {
    expect(
      (
        await recruiter
          .apply(ctx.http().get(`/internal/applications/${appId}/prescreen`))
          .expect(200)
      ).body,
    ).toEqual({ preScreen: null });
    await outsider.apply(ctx.http().post(`/internal/applications/${appId}/prescreen`)).expect(404);
    const sent = await recruiter
      .apply(ctx.http().post(`/internal/applications/${appId}/prescreen`))
      .expect(201);
    expect(sent.body).toMatchObject({ status: 'sent', answers: [] });
    expect(sent.body.transcript).toHaveLength(2);
    const row = await ctx.prisma.preScreen.findFirstOrThrow({ where: { applicationId: appId } });
    token = ctx.secretBox.decrypt(row.tokenEnc);
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'prescreen.sent', aggregateId: row.id },
      }),
    ).toBe(1);
  });

  it('walks the candidate through the questions in order', async () => {
    const view = await ctx.http().get(pub()).expect(200);
    expect(view.body).toMatchObject({
      status: 'sent',
      candidateFirstName: 'Meera',
      jobTitle: 'Credit Analyst',
      company: 'Orchid Bank',
      nextQuestionId: q.notice,
    });
    expect(view.body.transcript[0].text).toContain('Hi Meera!');
    expect(JSON.stringify(view.body)).not.toContain('expectedAnswer');

    await ctx.http().post(pub('/answers')).send({ questionId: q.years, answer: '5' }).expect(409);
    const bad = await ctx
      .http()
      .post(pub('/answers'))
      .send({ questionId: q.notice, answer: 'maybe' })
      .expect(400);
    expect(bad.body.error.message).toBe('Answer yes or no');
    let res = await ctx
      .http()
      .post(pub('/answers'))
      .send({ questionId: q.notice, answer: 'yes' })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'in_progress', nextQuestionId: q.years });
    res = await ctx
      .http()
      .post(pub('/answers'))
      .send({ questionId: q.years, answer: '2' })
      .expect(200);
    res = await ctx
      .http()
      .post(pub('/answers'))
      .send({ questionId: q.city, answer: 'Pune' })
      .expect(200);
    expect(res.body.transcript.at(-1).text).toBe('Anything else we should know? (optional)');
    res = await ctx
      .http()
      .post(pub('/answers'))
      .send({ questionId: q.note, answer: '' })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'completed', nextQuestionId: null });
    expect(res.body.transcript.at(-2).text).toBe('Skipped');
    await ctx.http().post(pub('/answers')).send({ questionId: q.note, answer: 'x' }).expect(409);
  });

  it('puts the answers on the application and tells the worker', async () => {
    const answers = await ctx.prisma.screeningAnswer.findMany({
      where: { applicationId: appId },
      orderBy: { questionId: 'asc' },
    });
    expect(answers.map((a) => [a.answer, a.passed])).toEqual([
      ['yes', true],
      ['2', false],
      ['Pune', null],
    ]);
    expect(
      (await ctx.prisma.application.findUniqueOrThrow({ where: { id: appId } })).knockoutFailed,
    ).toBe(true);
    const mine = await recruiter
      .apply(ctx.http().get(`/internal/applications/${appId}/prescreen`))
      .expect(200);
    expect(mine.body.preScreen).toMatchObject({
      status: 'completed',
      knockoutFailed: true,
      summary: null,
    });
    expect(
      await ctx.prisma.outboxEvent.count({ where: { eventType: 'prescreen.completed' } }),
    ).toBe(1);
  });

  it('replaces an old link when a new one is sent', async () => {
    const old = token;
    await recruiter.apply(ctx.http().post(`/internal/applications/${appId}/prescreen`)).expect(201);
    await ctx.http().get(`/public/prescreen/${old}`).expect(200);
    const rows = await ctx.prisma.preScreen.findMany({
      where: { applicationId: appId },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map((r) => r.status)).toEqual(['completed', 'sent']);
    await ctx.http().get('/public/prescreen/not-a-real-token-at-all-xyz').expect(404);
  });
});
