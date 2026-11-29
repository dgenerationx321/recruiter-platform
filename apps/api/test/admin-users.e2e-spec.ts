import { CookieJar } from './support/cookie-jar';
import { TestContext, totp } from './support/test-context';

describe('Internal user administration (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('permissions', () => {
    it('forbids staff without iam.user.read', async () => {
      const recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
      const res = await recruiter.apply(ctx.http().get('/admin/users')).expect(403);
      expect(res.body.error).toMatchObject({
        code: 'FORBIDDEN',
        details: { permission: 'iam.user.read' },
      });
    });

    it('keeps client admins (org scope) out of platform admin routes', async () => {
      const client = await ctx.prisma.organization.create({
        data: { id: '01M8K68TKB89Q1K68QV6ED8RZZ', type: 'client', name: 'Client Co' },
      });
      const clientAdmin = await ctx.createUser({
        roleKey: 'client_admin',
        userType: 'client',
        orgId: client.id,
      });
      const jar = await ctx.signIn(clientAdmin, 'client');
      await jar.apply(ctx.http().get('/admin/users')).expect(403);
      await jar.apply(ctx.http().get('/admin/roles')).expect(403);
    });
  });

  it('lists the seeded system roles with their grants', async () => {
    const res = await admin.apply(ctx.http().get('/admin/roles')).expect(200);
    expect(res.body.map((r: { key: string }) => r.key)).toEqual(
      expect.arrayContaining(['super_admin', 'recruiter', 'screener', 'client_admin', 'candidate']),
    );
    const screener = res.body.find((r: { key: string }) => r.key === 'screener');
    expect(screener.permissions).toEqual(
      expect.arrayContaining([{ code: 'screening.qc.decide', scope: 'own' }]),
    );
  });

  it('invites a user who accepts, sets a password and enrols 2FA', async () => {
    const invite = await admin
      .apply(ctx.http().post('/admin/users'))
      .send({ email: 'Neha.K@TalentBridge.test', fullName: 'Neha Kapoor', roleKeys: ['team_lead'] })
      .expect(201);
    expect(invite.body).toMatchObject({
      email: 'neha.k@talentbridge.test',
      status: 'invited',
      roles: [{ key: 'team_lead', name: 'Team lead' }],
      mfaEnabled: false,
    });
    expect(await ctx.prisma.outboxEvent.count({ where: { eventType: 'iam.user_invited' } })).toBe(
      1,
    );

    const duplicate = await admin
      .apply(ctx.http().post('/admin/users'))
      .send({ email: 'neha.k@talentbridge.test', fullName: 'Again', roleKeys: ['recruiter'] })
      .expect(409);
    expect(duplicate.body.error.code).toBe('USER_ALREADY_EXISTS');

    // Invited users cannot sign in before accepting.
    await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'internal', email: 'neha.k@talentbridge.test', password: 'anything-at-all' })
      .expect(401);

    // Resending voids the first link.
    const firstToken = await ctx.linkToken(invite.body.id, 'invite');
    await admin.apply(ctx.http().post(`/admin/users/${invite.body.id}/resend-invite`)).expect(204);
    await ctx
      .http()
      .post('/auth/invites/accept')
      .send({ token: firstToken, password: 'A-strong-passphrase' })
      .expect(400);

    const token = await ctx.linkToken(invite.body.id, 'invite');
    const accepted = await ctx
      .http()
      .post('/auth/invites/accept')
      .send({ token, password: 'A-strong-passphrase' })
      .expect(200);
    expect(accepted.body.status).toBe('mfa_setup_required');

    const setup = await ctx
      .http()
      .post('/auth/mfa/setup')
      .send({ setupToken: accepted.body.setupToken })
      .expect(200);
    const done = await ctx
      .http()
      .post('/auth/mfa/confirm')
      .send({ setupToken: accepted.body.setupToken, code: totp(setup.body.secret) })
      .expect(200);
    expect(done.body.user).toMatchObject({ fullName: 'Neha Kapoor', mfaEnabled: true });

    const list = await admin.apply(ctx.http().get('/admin/users?q=neha')).expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ status: 'active', mfaEnabled: true });
  });

  it('refuses roles meant for another kind of user', async () => {
    const res = await admin
      .apply(ctx.http().post('/admin/users'))
      .send({
        email: 'x@talentbridge.test',
        fullName: 'X',
        roleKeys: ['client_admin', 'no_such_role'],
      })
      .expect(422);
    expect(res.body.error).toMatchObject({
      code: 'ROLE_NOT_ASSIGNABLE',
      details: { unknown: ['no_such_role'], wrongUserType: ['client_admin'] },
    });
  });

  it('changes roles with optimistic locking; new permissions apply at once', async () => {
    const user = await ctx.createUser({ roleKey: 'recruiter' });
    const jar = await ctx.signIn(user);
    await jar.apply(ctx.http().get('/admin/users')).expect(403);

    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    await admin
      .apply(ctx.http().patch(`/admin/users/${user.id}`))
      .send({ version: row.version, roleKeys: ['recruiter', 'super_admin'] })
      .expect(200);

    const stale = await admin
      .apply(ctx.http().patch(`/admin/users/${user.id}`))
      .send({ version: row.version, fullName: 'Stale write' })
      .expect(409);
    expect(stale.body.error.code).toBe('CONFLICT');

    await jar.apply(ctx.http().get('/admin/users')).expect(200);
  });

  it('deactivation signs the user out everywhere immediately', async () => {
    const user = await ctx.createUser({ roleKey: 'screener' });
    const jar = await ctx.signIn(user);
    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });

    const res = await admin
      .apply(ctx.http().patch(`/admin/users/${user.id}`))
      .send({ version: row.version, status: 'disabled' })
      .expect(200);
    expect(res.body.status).toBe('disabled');

    await jar.apply(ctx.http().get('/auth/me')).expect(401);
    await jar.apply(ctx.http().post('/auth/refresh')).expect(401);
    await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'internal', email: user.email, password: user.password })
      .expect(401);
  });

  it('an admin cannot change their own status or roles', async () => {
    const me = await admin.apply(ctx.http().get('/auth/me')).expect(200);
    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: me.body.user.id } });
    const res = await admin
      .apply(ctx.http().patch(`/admin/users/${row.id}`))
      .send({ version: row.version, status: 'disabled' })
      .expect(422);
    expect(res.body.error.code).toBe('CANNOT_MODIFY_SELF');
  });

  it('reset 2FA ends sessions and forces enrolment on next sign-in', async () => {
    const user = await ctx.createUser({ roleKey: 'finance' });
    const jar = await ctx.signIn(user);
    await admin.apply(ctx.http().post(`/admin/users/${user.id}/reset-mfa`)).expect(204);
    await jar.apply(ctx.http().get('/auth/me')).expect(401);

    const login = await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'internal', email: user.email, password: user.password })
      .expect(200);
    expect(login.body.status).toBe('mfa_setup_required');
  });

  it('validates ids in the path', async () => {
    const res = await admin.apply(ctx.http().post('/admin/users/not-a-ulid/reset-mfa')).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});
