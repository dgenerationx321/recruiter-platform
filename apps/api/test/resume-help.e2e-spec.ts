import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Resume help (e2e)', () => {
  let ctx: TestContext;
  let candidate: CookieJar;
  let jobId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    candidate = (await ctx.signInCandidate('asha.help@example.com')).jar;
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme Bank' },
    });
    jobId = newId();
    await ctx.prisma.job.create({
      data: {
        id: jobId,
        orgId: ctx.platformOrgId,
        clientOrgId,
        source: 'internal',
        title: 'Backend Engineer',
        description: '<p>Build APIs.</p>',
        minExpMonths: 24,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        visibility: 'public',
        publishedAt: new Date(),
        slug: `backend-${jobId.slice(-8).toLowerCase()}`,
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('queues help against a job on the board and lets only the candidate read it', async () => {
    const res = await candidate
      .apply(ctx.http().post('/candidate/resume-help'))
      .send({ jobId })
      .expect(201);
    expect(res.body).toMatchObject({
      status: 'pending',
      job: { id: jobId, title: 'Backend Engineer' },
      result: null,
    });
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'resume_help.requested', aggregateId: res.body.id },
      }),
    ).toBe(1);
    const one = await candidate
      .apply(ctx.http().get(`/candidate/resume-help/${res.body.id as string}`))
      .expect(200);
    expect(one.body.id).toBe(res.body.id);
    const recent = await candidate.apply(ctx.http().get('/candidate/resume-help')).expect(200);
    expect(recent.body).toHaveLength(1);

    const other = (await ctx.signInCandidate('ravi.help@example.com')).jar;
    await other
      .apply(ctx.http().get(`/candidate/resume-help/${res.body.id as string}`))
      .expect(404);
    const staff = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    await staff.apply(ctx.http().post('/candidate/resume-help').send({})).expect(403);
  });

  it('refuses jobs that are not on the board, and limits requests per day', async () => {
    await candidate
      .apply(ctx.http().post('/candidate/resume-help'))
      .send({ jobId: newId() })
      .expect(404);
    // One request was made above; nine more fit in the day.
    for (let i = 0; i < 9; i++) {
      await candidate.apply(ctx.http().post('/candidate/resume-help')).send({}).expect(201);
    }
    await candidate.apply(ctx.http().post('/candidate/resume-help')).send({}).expect(429);
  });
});
