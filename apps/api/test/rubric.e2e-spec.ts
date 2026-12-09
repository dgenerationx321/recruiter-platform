import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Screening rubric (e2e)', () => {
  let ctx: TestContext;
  let recruiter: CookieJar;
  let admin: CookieJar;
  let jobId: string;
  let bareJobId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const clientId = newId();
    await ctx.prisma.organization.create({ data: { id: clientId, type: 'client', name: 'Acme' } });
    const job = (id: string) => ({
      id,
      orgId: ctx.platformOrgId,
      clientOrgId: clientId,
      source: 'internal',
      title: 'Backend Engineer',
      description: '<p>Build APIs.</p>',
      minExpMonths: 24,
      maxExpMonths: 60,
      workMode: 'remote',
      employmentType: 'full_time',
      status: 'live',
      slug: `backend-${id.slice(-8).toLowerCase()}`,
      publishedAt: new Date(),
      assignments: { create: { userId: recruiterUser.id, role: 'recruiter' } },
    });
    jobId = newId();
    bareJobId = newId();
    await ctx.prisma.job.create({ data: job(jobId) });
    await ctx.prisma.job.create({ data: job(bareJobId) });
    // As the worker drafts it on publish.
    await ctx.prisma.jobRubric.create({
      data: {
        jobId,
        orgId: ctx.platformOrgId,
        source: 'ai',
        generatedAt: new Date(),
        criteria: [
          { label: 'Java', description: null, kind: 'skill', weight: 5, mustHave: true },
          { label: 'REST APIs', description: null, kind: 'skill', weight: 3, mustHave: false },
        ],
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const url = (id = jobId) => `/internal/jobs/${id}/rubric`;

  it('shows the drafted rubric to people on the job', async () => {
    const res = await recruiter.apply(ctx.http().get(url())).expect(200);
    expect(res.body).toMatchObject({
      generating: false,
      can: { edit: false },
      rubric: { status: 'draft', source: 'ai', version: 1, can: { edit: false, manage: false } },
    });
    expect(res.body.rubric.criteria).toHaveLength(2);
    // Not drafted yet: on its way.
    const bare = await recruiter.apply(ctx.http().get(url(bareJobId))).expect(200);
    expect(bare.body).toEqual({ rubric: null, generating: true, can: { edit: false } });
    // Recruiters read; leads and admins change it.
    await recruiter
      .apply(ctx.http().post(`${url()}/lock`))
      .send({ version: 1 })
      .expect(403);
  });

  it('edits, locks, unlocks and asks for a fresh draft, guarded by version', async () => {
    const edited = await admin
      .apply(ctx.http().put(url()))
      .send({
        version: 1,
        criteria: [
          { label: 'REST APIs', weight: 3 },
          { label: '  Java  ', weight: 5, mustHave: true },
          { label: 'Payments domain', kind: 'domain', weight: 4 },
        ],
      })
      .expect(200);
    expect(edited.body).toMatchObject({ source: 'manual', status: 'draft', version: 2 });
    expect(edited.body.criteria.map((c: { label: string }) => c.label)).toEqual([
      'Java',
      'Payments domain',
      'REST APIs',
    ]);

    await admin
      .apply(ctx.http().put(url()))
      .send({ version: 1, criteria: [{ label: 'Go', weight: 2 }] })
      .expect(409);
    await admin.apply(ctx.http().put(url())).send({ version: 2, criteria: [] }).expect(400);

    const locked = await admin
      .apply(ctx.http().post(`${url()}/lock`))
      .send({ version: 2 })
      .expect(200);
    expect(locked.body).toMatchObject({
      status: 'locked',
      version: 3,
      lockedBy: { fullName: 'Test super_admin' },
      can: { edit: false, manage: true },
    });
    const blocked = await admin
      .apply(ctx.http().put(url()))
      .send({ version: 3, criteria: [{ label: 'Go', weight: 2 }] })
      .expect(409);
    expect(blocked.body.error.code).toBe('RUBRIC_LOCKED');
    await admin
      .apply(ctx.http().post(`${url()}/regenerate`))
      .send({ version: 3 })
      .expect(409);

    const unlocked = await admin
      .apply(ctx.http().post(`${url()}/unlock`))
      .send({ version: 3 })
      .expect(200);
    expect(unlocked.body).toMatchObject({ status: 'draft', lockedBy: null, version: 4 });

    const redraft = await admin
      .apply(ctx.http().post(`${url()}/regenerate`))
      .send({ version: 4 })
      .expect(200);
    expect(redraft.body).toMatchObject({ source: 'ai', version: 5 });
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'rubric.requested', aggregateId: jobId },
      }),
    ).toBe(1);
    expect(
      await ctx.prisma.auditLog.count({
        where: { entityId: jobId, action: { startsWith: 'screening.rubric.' } },
      }),
    ).toBe(4);
  });
});
