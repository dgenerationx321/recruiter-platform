import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('AI screening results (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let outsider: CookieJar;
  let admin: CookieJar;
  let jobId: string;
  const apps = { scored: newId(), fresh: newId() };

  beforeAll(async () => {
    ctx = await TestContext.create();
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Acme' },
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
        slug: `backend-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: { create: { userId: recruiterUser.id, role: 'recruiter' } },
        rubric: {
          create: {
            orgId: ctx.platformOrgId,
            source: 'ai',
            criteria: [
              { label: 'Java', description: null, kind: 'skill', weight: 5, mustHave: true },
            ],
          },
        },
      },
    });
    for (const [key, id] of Object.entries(apps)) {
      const candidateId = newId();
      await ctx.prisma.candidate.create({
        data: {
          id: candidateId,
          orgId: ctx.platformOrgId,
          source: 'manual',
          fullName: `Cand ${key}`,
        },
      });
      await ctx.prisma.application.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          jobId,
          candidateId,
          clientOrgId,
          source: 'sourced',
          ...(key === 'scored' ? { stage: 'ai_screened', aiScore: 62, aiBucket: 'possible' } : {}),
        },
      });
    }
    // As the worker writes it.
    await ctx.prisma.aiScreening.create({
      data: {
        applicationId: apps.scored,
        orgId: ctx.platformOrgId,
        jobId,
        status: 'scored',
        rubricVersion: 1,
        rubricScore: 60,
        ruleScore: 70,
        finalScore: 62,
        breakdown: [
          { label: 'Java', weight: 5, mustHave: true, score: 3, evidence: 'Two years of Java' },
        ],
        rules: [{ key: 'experience', passed: true, detail: 'Within range' }],
        summary: 'Solid backend basics.',
        redFlags: ['Short stints'],
        suggestedQuestions: ['Why did you leave your last two jobs quickly?'],
        scoredAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const screening = (id: string) => `/internal/applications/${id}/screening`;

  it('shows the score, breakdown and evidence to people on the job', async () => {
    const res = await recruiter.apply(ctx.http().get(screening(apps.scored))).expect(200);
    expect(res.body.screening).toMatchObject({
      status: 'scored',
      score: 62,
      bucket: 'possible',
      aiScore: 62,
      criteria: [{ label: 'Java', score: 3, evidence: 'Two years of Java' }],
      redFlags: ['Short stints'],
      override: null,
      can: { rerun: true, override: true },
    });
    const none = await recruiter.apply(ctx.http().get(screening(apps.fresh))).expect(200);
    expect(none.body).toEqual({ screening: null });
    await outsider.apply(ctx.http().get(screening(apps.scored))).expect(404);

    // Cards carry the ranking score.
    const cards = await recruiter
      .apply(ctx.http().get(`/internal/jobs/${jobId}/applications`))
      .expect(200);
    expect(
      (cards.body.items as { id: string; score: number | null; bucket: string | null }[]).find(
        (c) => c.id === apps.scored,
      ),
    ).toMatchObject({ score: 62, bucket: 'possible' });
  });

  it('records an override with a reason and ranks by it', async () => {
    await recruiter
      .apply(ctx.http().post(`${screening(apps.scored)}/override`))
      .send({ score: 85, reason: 'short' })
      .expect(400);
    const res = await recruiter
      .apply(ctx.http().post(`${screening(apps.scored)}/override`))
      .send({ score: 85, reason: 'Strong Java depth on the screening call' })
      .expect(200);
    expect(res.body).toMatchObject({
      score: 85,
      bucket: 'strong',
      aiScore: 62,
      override: {
        score: 85,
        reason: 'Strong Java depth on the screening call',
        by: { fullName: 'Test recruiter' },
      },
    });
    expect(
      await ctx.prisma.application.findUniqueOrThrow({ where: { id: apps.scored } }),
    ).toMatchObject({ aiScore: 85, aiBucket: 'strong' });
    expect(
      await ctx.prisma.auditLog.count({
        where: { entityId: apps.scored, action: 'screening.score.overridden' },
      }),
    ).toBe(1);
    // Nothing to override before a screening exists.
    await recruiter
      .apply(ctx.http().post(`${screening(apps.fresh)}/override`))
      .send({ score: 50, reason: 'No screening yet, testing' })
      .expect(409);
  });

  it('queues re-runs, whole-job screening, and scoring on rubric lock', async () => {
    const rerun = await recruiter
      .apply(ctx.http().post(`${screening(apps.scored)}/rerun`))
      .expect(202);
    expect(rerun.body.screening).toMatchObject({ status: 'queued', score: 85 });

    const all = await recruiter
      .apply(ctx.http().post(`/internal/jobs/${jobId}/screen`))
      .send({ scope: 'unscored' })
      .expect(202);
    expect(all.body).toEqual({ queued: 1 });

    await admin
      .apply(ctx.http().post(`/internal/jobs/${jobId}/rubric/lock`))
      .send({ version: 1 })
      .expect(200);
    const requested = await ctx.prisma.outboxEvent.findMany({
      where: { eventType: 'screening.requested' },
      select: { aggregateId: true },
    });
    // Re-run (scored), screen-all (fresh), and lock (fresh, still unranked).
    expect(requested.map((r) => r.aggregateId).sort()).toEqual(
      [apps.scored, apps.fresh, apps.fresh].sort(),
    );
  });
});
