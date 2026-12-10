import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Roles, AI settings and features (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;
  let recruiter: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
    recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const send = (jar: CookieJar, method: 'post' | 'put' | 'delete', url: string, body?: object) => {
    const r = jar.apply(ctx.http()[method](url));
    return body ? r.send(body) : r;
  };

  it('creates custom roles whose changes reach their holders at once', async () => {
    await send(recruiter, 'post', '/admin/roles', {
      name: 'X',
      userType: 'internal',
      grants: [],
    }).expect(403);
    await send(admin, 'post', '/admin/roles', {
      name: 'Client analyst',
      userType: 'client',
      grants: [{ code: 'reports.report.read', scope: 'all' }],
    }).expect(400);
    const created = await send(admin, 'post', '/admin/roles', {
      name: 'Reporting analyst',
      description: 'Reads reports only',
      userType: 'internal',
      grants: [
        { code: 'reports.report.read', scope: 'all' },
        { code: 'jobs.job.read', scope: 'all' },
      ],
    }).expect(201);
    expect(created.body).toMatchObject({
      key: 'custom_reporting_analyst',
      isSystem: false,
      permissions: expect.arrayContaining([{ code: 'reports.report.read', scope: 'all' }]),
    });
    const roleId = created.body.id as string;

    // Someone holding it can read reports...
    const analyst = await ctx.createUser({ roleKey: 'recruiter' });
    await ctx.prisma.userRole.deleteMany({ where: { userId: analyst.id } });
    await ctx.prisma.userRole.create({ data: { userId: analyst.id, roleId } });
    const jar = await ctx.signIn(analyst);
    await jar.apply(ctx.http().get('/internal/reports/funnel')).expect(200);
    // ...until the role loses that permission.
    await send(admin, 'put', `/admin/roles/${roleId}`, {
      name: 'Reporting analyst',
      userType: 'internal',
      grants: [{ code: 'jobs.job.read', scope: 'all' }],
    }).expect(200);
    await jar.apply(ctx.http().get('/internal/reports/funnel')).expect(403);

    expect(
      (await send(admin, 'delete', `/admin/roles/${roleId}`).expect(409)).body.error.code,
    ).toBe('ROLE_IN_USE');
    const system = await ctx.prisma.role.findFirstOrThrow({
      where: { key: 'recruiter', orgId: null },
    });
    await send(admin, 'put', `/admin/roles/${system.id}`, {
      name: 'Changed',
      userType: 'internal',
      grants: [{ code: 'jobs.job.read', scope: 'own' }],
    }).expect(404);
  });

  it('keeps AI settings valid and reports this month’s usage', async () => {
    expect((await admin.apply(ctx.http().get('/admin/settings/ai')).expect(200)).body).toEqual({
      mode: 'auto',
      strongThreshold: 75,
      possibleThreshold: 55,
      monthlySpendCapUsd: null,
    });
    await send(admin, 'put', '/admin/settings/ai', {
      mode: 'rules',
      strongThreshold: 60,
      possibleThreshold: 70,
      monthlySpendCapUsd: null,
    }).expect(400);
    await send(admin, 'put', '/admin/settings/ai', {
      mode: 'rules',
      strongThreshold: 80,
      possibleThreshold: 60,
      monthlySpendCapUsd: 50,
    }).expect(200);
    expect(
      (await admin.apply(ctx.http().get('/admin/settings/ai')).expect(200)).body,
    ).toMatchObject({
      mode: 'rules',
      strongThreshold: 80,
      monthlySpendCapUsd: 50,
    });
    const usage = await admin.apply(ctx.http().get('/admin/settings/ai/usage')).expect(200);
    expect(usage.body).toMatchObject({ month: expect.stringMatching(/^\d{4}-\d{2}$/), runs: 0 });
    await recruiter.apply(ctx.http().get('/admin/settings/ai')).expect(403);
  });

  it('switches features for every portal', async () => {
    const before = await ctx.http().get('/public/features').expect(200);
    expect(before.body).toMatchObject({ jobAlerts: true, whatsapp: true });
    await send(admin, 'put', '/admin/settings/features', {
      ...before.body,
      whatsapp: false,
    }).expect(200);
    expect((await ctx.http().get('/public/features').expect(200)).body.whatsapp).toBe(false);
  });
});
