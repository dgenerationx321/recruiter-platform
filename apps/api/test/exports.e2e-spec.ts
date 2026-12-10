import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Exports (e2e)', () => {
  let ctx: TestContext;
  let founder: CookieJar;
  let recruiter: CookieJar;
  let outsider: CookieJar;
  let jobId: string;
  let otherJobId: string;
  let clientOrgId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    founder = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    outsider = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
    clientOrgId = newId();
    await ctx.prisma.organization.create({
      data: { id: clientOrgId, type: 'client', name: 'Lumen Health' },
    });
    const job = async (assign: boolean) => {
      const id = newId();
      await ctx.prisma.job.create({
        data: {
          id,
          orgId: ctx.platformOrgId,
          clientOrgId,
          source: 'internal',
          title: `Staff Nurse ${id.slice(-4)}`,
          description: '<p>Care.</p>',
          minExpMonths: 0,
          maxExpMonths: 60,
          workMode: 'onsite',
          employmentType: 'full_time',
          status: 'live',
          slug: `nurse-${id.slice(-8).toLowerCase()}`,
          ...(assign
            ? { assignments: { create: { userId: recruiterUser.id, role: 'recruiter' } } }
            : {}),
        },
      });
      return id;
    };
    jobId = await job(true);
    otherJobId = await job(false);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('starts a pipeline export for a job you work on, and queues it', async () => {
    const res = await recruiter
      .apply(ctx.http().post(`/internal/jobs/${jobId}/pipeline/export`))
      .expect(201);
    expect(res.body).toMatchObject({
      kind: 'pipeline',
      label: expect.stringMatching(/^Pipeline: Staff Nurse/),
      status: 'queued',
      downloadable: false,
    });
    const row = await ctx.prisma.exportJob.findUniqueOrThrow({ where: { id: res.body.id } });
    // Recruiters may reveal contact details, so the file carries them.
    expect(row.params).toEqual({ kind: 'pipeline', jobId, includeContact: true });
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'export.requested', aggregateId: res.body.id },
      }),
    ).toBe(1);
    expect(
      await ctx.prisma.auditLog.count({
        where: { action: 'exports.pipeline.requested', entityId: res.body.id },
      }),
    ).toBe(1);

    // Only its creator sees it; a finished file is needed before downloading.
    const mine = await recruiter.apply(ctx.http().get('/me/exports')).expect(200);
    expect(mine.body.items.map((i: { id: string }) => i.id)).toContain(res.body.id);
    await outsider.apply(ctx.http().get(`/me/exports/${res.body.id}`)).expect(404);
    const early = await recruiter
      .apply(ctx.http().get(`/me/exports/${res.body.id}/download`))
      .expect(409);
    expect(early.body.error.code).toBe('EXPORT_NOT_READY');
  });

  it('refuses a pipeline you do not work on and candidate exports without the right', async () => {
    await recruiter
      .apply(ctx.http().post(`/internal/jobs/${otherJobId}/pipeline/export`))
      .expect(404);
    await recruiter
      .apply(ctx.http().post('/internal/candidates/export').send({ keywords: 'nurse' }))
      .expect(403);
  });

  it('lets finance export the invoice register, and nobody else', async () => {
    await recruiter.apply(ctx.http().post('/admin/invoices/export').send({})).expect(403);
    const res = await founder
      .apply(ctx.http().post('/admin/invoices/export').send({ status: 'issued', clientOrgId }))
      .expect(201);
    expect(res.body).toMatchObject({ kind: 'invoices', label: 'Invoices: Lumen Health: issued' });
  });

  it('marks a finished export downloadable until it expires', async () => {
    const id = newId();
    const userId = (await ctx.prisma.exportJob.findFirstOrThrow({ where: { kind: 'invoices' } }))
      .createdBy;
    await ctx.prisma.exportJob.create({
      data: {
        id,
        orgId: ctx.platformOrgId,
        kind: 'invoices',
        label: 'Invoices',
        params: { kind: 'invoices', status: null, clientOrgId: null },
        status: 'completed',
        totalRows: 0,
        fileId: newId(),
        createdBy: userId,
        finishedAt: new Date(Date.now() - 8 * 86_400_000),
      },
    });
    const res = await founder.apply(ctx.http().get(`/me/exports/${id}`)).expect(200);
    expect(res.body).toMatchObject({ status: 'completed', downloadable: false });
    const expired = await founder.apply(ctx.http().get(`/me/exports/${id}/download`)).expect(409);
    expect(expired.body.error.message).toMatch(/expired/);
  });
});
