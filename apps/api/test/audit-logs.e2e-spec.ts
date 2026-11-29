import { CookieJar } from './support/cookie-jar';
import { TestContext, type TestUser } from './support/test-context';

describe('Audit log viewer (e2e)', () => {
  let ctx: TestContext;
  let adminUser: TestUser;
  let admin: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    adminUser = await ctx.createUser({ roleKey: 'super_admin' });
    admin = await ctx.signIn(adminUser);
    // A few entries from real actions.
    await admin
      .apply(ctx.http().post('/admin/masters/skills'))
      .send({ name: 'Elixir' })
      .expect(201);
    await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'internal', email: adminUser.email, password: 'wrong-password-1' })
      .expect(401);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const query = (params: Record<string, string | number>) =>
    admin.apply(ctx.http().get('/admin/audit-logs')).query(params);

  it('lists entries newest first with the actor resolved', async () => {
    const res = await query({}).expect(200);
    const ids = res.body.items.map((item: { id: string }) => BigInt(item.id));
    expect([...ids].sort((a, b) => (a > b ? -1 : 1))).toEqual(ids);

    const created = res.body.items.find(
      (item: { action: string }) => item.action === 'masters.master.created',
    );
    expect(created).toMatchObject({
      entityType: 'master',
      actorType: 'user',
      actor: { id: adminUser.id, email: adminUser.email },
      after: { name: 'Elixir' },
    });
  });

  it('filters by module, action prefix and entity', async () => {
    const auth = await query({ module: 'auth' }).expect(200);
    expect(auth.body.items.length).toBeGreaterThan(0);
    expect(
      auth.body.items.every((item: { action: string }) => item.action.startsWith('auth.')),
    ).toBe(true);

    const failed = await query({ action: 'auth.login' }).expect(200);
    expect(failed.body.items.map((item: { action: string }) => item.action)).toEqual(
      expect.arrayContaining(['auth.login.failed', 'auth.login.succeeded']),
    );

    const masters = await query({ entityType: 'master' }).expect(200);
    expect(masters.body.items).toHaveLength(1);
  });

  it('filters by actor email, and an unknown email matches nothing', async () => {
    const mine = await query({ actorEmail: adminUser.email.toUpperCase() }).expect(200);
    expect(mine.body.items.length).toBeGreaterThan(0);
    expect(
      mine.body.items.every(
        (item: { actor: { id: string } | null }) => item.actor?.id === adminUser.id,
      ),
    ).toBe(true);

    const nobody = await query({ actorEmail: 'nobody@test.local' }).expect(200);
    expect(nobody.body).toEqual({ items: [], nextCursor: null });
  });

  it('filters by IST day', async () => {
    const future = await query({ from: '2099-01-01' }).expect(200);
    expect(future.body.items).toHaveLength(0);
    const bad = await query({ from: '2026-11-02', to: '2026-11-01' }).expect(400);
    expect(bad.body.error.details.issues[0].path).toBe('to');
  });

  it('pages with a cursor', async () => {
    const first = await query({ limit: 2 }).expect(200);
    expect(first.body.items).toHaveLength(2);
    expect(first.body.nextCursor).toBe(first.body.items[1].id);
    const second = await query({ limit: 2, cursor: first.body.nextCursor }).expect(200);
    expect(BigInt(second.body.items[0].id)).toBeLessThan(BigInt(first.body.items[1].id));
  });

  it('is reserved for platform-wide auditors', async () => {
    const lead = await ctx.signIn(await ctx.createUser({ roleKey: 'team_lead' }));
    await lead.apply(ctx.http().get('/admin/audit-logs')).expect(403);
  });
});
