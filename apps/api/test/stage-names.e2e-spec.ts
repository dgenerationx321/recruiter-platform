import { newId } from '@recruit/contracts';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Client stage names (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;
  let recruiter: CookieJar;
  let clientOrgId: string;
  let jobId: string;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    const recruiterUser = await ctx.createUser({ roleKey: 'recruiter' });
    recruiter = await ctx.signIn(recruiterUser);
    clientOrgId = newId();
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
        title: 'Analyst',
        description: '<p>Numbers.</p>',
        minExpMonths: 0,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        slug: `analyst-${jobId.slice(-8).toLowerCase()}`,
        publishedAt: new Date(),
        assignments: { create: [{ userId: recruiterUser.id, role: 'recruiter' }] },
      },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('renames stages for one client, keeping keys and categories', async () => {
    expect(
      (await admin.apply(ctx.http().get(`/admin/orgs/${clientOrgId}/stage-names`)).expect(200))
        .body,
    ).toEqual({});
    await recruiter
      .apply(ctx.http().put(`/admin/orgs/${clientOrgId}/stage-names`))
      .send({ l1_done: 'HR screen' })
      .expect(403);
    await admin
      .apply(ctx.http().put(`/admin/orgs/${clientOrgId}/stage-names`))
      .send({ l1_done: 'X' })
      .expect(400);
    await admin
      .apply(ctx.http().put(`/admin/orgs/${clientOrgId}/stage-names`))
      .send({ l1_done: 'HR screen', interview: 'Panel round' })
      .expect(200);
    const summary = await recruiter
      .apply(ctx.http().get(`/internal/jobs/${jobId}/pipeline`))
      .expect(200);
    const stage = (key: string) => summary.body.stages.find((s: { key: string }) => s.key === key);
    expect(stage('l1_done')).toMatchObject({ name: 'HR screen', category: 'screening' });
    expect(stage('interview')).toMatchObject({ name: 'Panel round', category: 'interview' });
    expect(stage('submitted').name).toBe('Submitted');
  });
});
