import { CookieJar } from './support/cookie-jar';
import { TestContext, totp } from './support/test-context';

describe('Staff sign-in, 2FA and sessions (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await TestContext.create();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('rejects anonymous requests to protected routes', async () => {
    const res = await ctx.http().get('/auth/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('enrols 2FA on first sign-in, then requires it every time', async () => {
    const user = await ctx.createUser({ roleKey: 'recruiter', mfa: false });

    const login = await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'internal', email: user.email, password: user.password })
      .expect(200);
    expect(login.body).toEqual({ status: 'mfa_setup_required', setupToken: expect.any(String) });
    expect(login.headers['set-cookie']).toBeUndefined();

    const setup = await ctx
      .http()
      .post('/auth/mfa/setup')
      .send({ setupToken: login.body.setupToken })
      .expect(200);
    expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\/TalentBridge:/);

    await ctx
      .http()
      .post('/auth/mfa/confirm')
      .send({ setupToken: login.body.setupToken, code: '000000' })
      .expect(400);

    const confirm = await ctx
      .http()
      .post('/auth/mfa/confirm')
      .send({ setupToken: login.body.setupToken, code: totp(setup.body.secret) })
      .expect(200);
    expect(confirm.body.status).toBe('authenticated');
    expect(confirm.body.user).toMatchObject({ id: user.id, mfaEnabled: true });

    const cookies = (confirm.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(cookies).toMatch(/rp_at=.*HttpOnly.*SameSite=Lax/i);
    expect(cookies).toMatch(/rp_rt=.*Path=\/auth.*HttpOnly/i);
    expect(cookies).not.toMatch(/rp_csrf=[^\n]*HttpOnly/i);

    const jar = new CookieJar().store(confirm);
    const me = await jar.apply(ctx.http().get('/auth/me')).expect(200);
    expect(me.body.roles).toEqual([{ key: 'recruiter', name: 'Recruiter' }]);
    expect(me.body.permissions).toMatchObject({
      'jobs.job.read': 'own',
      'candidates.candidate.search': 'all',
    });
    expect(me.body.permissions['jobs.job.approve']).toBeUndefined();

    // Next sign-in asks for a code; the code just used (same time step) is refused as a replay.
    const again = await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'internal', email: user.email, password: user.password })
      .expect(200);
    expect(again.body.status).toBe('mfa_required');
    const replay = await ctx
      .http()
      .post('/auth/mfa/verify')
      .send({ challengeToken: again.body.challengeToken, code: totp(setup.body.secret) })
      .expect(400);
    expect(replay.body.error.code).toBe('INVALID_CODE');
    await ctx
      .http()
      .post('/auth/mfa/verify')
      .send({ challengeToken: again.body.challengeToken, code: totp(setup.body.secret, 1) })
      .expect(200);
  });

  it('returns the same pending secret when 2FA setup is started twice (double submit, StrictMode)', async () => {
    const user = await ctx.createUser({ roleKey: 'bd', mfa: false });
    const login = await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'internal', email: user.email, password: user.password })
      .expect(200);
    const [a, b] = await Promise.all([
      ctx.http().post('/auth/mfa/setup').send({ setupToken: login.body.setupToken }),
      ctx.http().post('/auth/mfa/setup').send({ setupToken: login.body.setupToken }),
    ]);
    expect(a.status).toBe(200);
    expect(b.body.secret).toBe(a.body.secret);
    await ctx
      .http()
      .post('/auth/mfa/confirm')
      .send({ setupToken: login.body.setupToken, code: totp(a.body.secret) })
      .expect(200);
  });

  it('gives the same answer for unknown accounts, wrong passwords and the wrong portal', async () => {
    const user = await ctx.createUser({ roleKey: 'screener' });
    const attempts = [
      { portal: 'internal', email: 'nobody@test.local', password: 'whatever-123' },
      { portal: 'internal', email: user.email, password: 'wrong-password-1' },
      { portal: 'client', email: user.email, password: user.password },
    ];
    for (const body of attempts) {
      const res = await ctx.http().post('/auth/login').send(body).expect(401);
      expect(res.body.error).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect',
      });
    }
  });

  it('locks an account for a while after 5 wrong passwords', async () => {
    const user = await ctx.createUser({ roleKey: 'bd' });
    for (let i = 0; i < 5; i++) {
      await ctx
        .http()
        .post('/auth/login')
        .send({ portal: 'internal', email: user.email, password: `wrong-${i}-xxxxx` })
        .expect(401);
    }
    const locked = await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'internal', email: user.email, password: user.password })
      .expect(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(locked.body.error.details.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('validates request bodies with the shared schemas', async () => {
    const res = await ctx
      .http()
      .post('/auth/login')
      .send({ portal: 'admin', email: 'x' })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(['portal', 'email', 'password']),
    );
  });

  describe('refresh token rotation', () => {
    it('rotates on refresh and treats a quick second use as a harmless tab race', async () => {
      const user = await ctx.createUser({ roleKey: 'team_lead' });
      const jar = await ctx.signIn(user);
      const oldRefresh = jar.get('rp_rt');

      const refreshed = await jar.apply(ctx.http().post('/auth/refresh')).expect(200);
      expect(refreshed.body.status).toBe('authenticated');
      const next = jar.clone().store(refreshed);
      expect(next.get('rp_rt')).not.toBe(oldRefresh);

      const race = await jar.apply(ctx.http().post('/auth/refresh')).expect(409);
      expect(race.body.error.code).toBe('REFRESH_CONFLICT');
      await next.apply(ctx.http().get('/auth/me')).expect(200);
    });

    it('revokes the whole session when an old refresh token is replayed', async () => {
      const user = await ctx.createUser({ roleKey: 'team_lead' });
      const stolen = await ctx.signIn(user);
      const legit = stolen
        .clone()
        .store(await stolen.apply(ctx.http().post('/auth/refresh')).expect(200));

      // Pretend the rotation happened a minute ago, outside the race window.
      await ctx.prisma.refreshToken.updateMany({
        where: { rotatedAt: { not: null }, session: { userId: user.id } },
        data: { rotatedAt: new Date(Date.now() - 60_000) },
      });

      const replay = await stolen.apply(ctx.http().post('/auth/refresh')).expect(401);
      expect(replay.body.error.code).toBe('SESSION_EXPIRED');
      await legit.apply(ctx.http().get('/auth/me')).expect(401);
      await legit.apply(ctx.http().post('/auth/refresh')).expect(401);

      const audit = await ctx.prisma.auditLog.findFirst({
        where: { action: 'auth.refresh.reuse_detected' },
      });
      expect(audit?.entityType).toBe('session');
    });
  });

  describe('CSRF protection', () => {
    it('refuses state changes with session cookies but no CSRF header', async () => {
      const user = await ctx.createUser({ roleKey: 'finance' });
      const jar = await ctx.signIn(user);

      const forged = await jar
        .apply(ctx.http().post('/auth/sessions/revoke-all'), { csrf: false })
        .expect(403);
      expect(forged.body.error.code).toBe('CSRF_TOKEN_INVALID');

      const wrong = await jar
        .apply(ctx.http().post('/auth/sessions/revoke-all'), { csrf: false })
        .set('x-csrf-token', 'guess')
        .expect(403);
      expect(wrong.body.error.code).toBe('CSRF_TOKEN_INVALID');

      // Reads are not affected.
      await jar.apply(ctx.http().get('/auth/me'), { csrf: false }).expect(200);
    });
  });

  describe('sessions', () => {
    it('lists devices and signs one out remotely', async () => {
      const user = await ctx.createUser({ roleKey: 'account_manager' });
      const laptop = await ctx.signIn(user);
      const phone = await ctx.signIn({ ...user, totpSecret: user.totpSecret }).catch(async () => {
        // Same TOTP step as the first sign-in: use the next one.
        const login = await ctx
          .http()
          .post('/auth/login')
          .send({ portal: 'internal', email: user.email, password: user.password });
        const verify = await ctx
          .http()
          .post('/auth/mfa/verify')
          .send({
            challengeToken: login.body.challengeToken,
            code: totp(user.totpSecret as string, 1),
          });
        return new CookieJar().store(verify);
      });

      const list = await laptop.apply(ctx.http().get('/auth/sessions')).expect(200);
      expect(list.body).toHaveLength(2);
      const other = list.body.find((s: { current: boolean }) => !s.current);

      await laptop.apply(ctx.http().delete(`/auth/sessions/${other.id}`)).expect(204);
      await phone.apply(ctx.http().get('/auth/me')).expect(401);
      await laptop.apply(ctx.http().get('/auth/me')).expect(200);
    });

    it('logout-all ends every session immediately, including access tokens', async () => {
      const user = await ctx.createUser({ roleKey: 'finance' });
      const jar = await ctx.signIn(user);
      const res = await jar.apply(ctx.http().post('/auth/sessions/revoke-all')).expect(204);
      expect((res.headers['set-cookie'] as unknown as string[]).join(';')).toMatch(/rp_at=;/);
      await jar.apply(ctx.http().get('/auth/me')).expect(401);
      await jar.apply(ctx.http().post('/auth/refresh')).expect(401);
    });

    it('logout clears cookies and kills the refresh token', async () => {
      const user = await ctx.createUser({ roleKey: 'screener' });
      const jar = await ctx.signIn(user);
      const out = await jar.apply(ctx.http().post('/auth/logout')).expect(204);
      const after = jar.clone().store(out);
      expect(after.has('rp_at')).toBe(false);
      await jar.apply(ctx.http().post('/auth/refresh')).expect(401);
      await jar.apply(ctx.http().get('/auth/me')).expect(401);
    });
  });

  describe('password reset', () => {
    it('emails a link (via the outbox), sets the new password and signs out everywhere', async () => {
      const user = await ctx.createUser({ roleKey: 'recruiter' });
      const jar = await ctx.signIn(user);

      await ctx
        .http()
        .post('/auth/password/forgot')
        .send({ portal: 'internal', email: user.email })
        .expect(202);
      // Unknown accounts get the same answer and nothing is queued for them.
      await ctx
        .http()
        .post('/auth/password/forgot')
        .send({ portal: 'internal', email: 'ghost@test.local' })
        .expect(202);
      expect(
        await ctx.prisma.outboxEvent.count({
          where: { eventType: 'auth.password_reset_requested' },
        }),
      ).toBe(1);

      const token = await ctx.linkToken(user.id, 'password_reset');
      await ctx.http().post('/auth/password/reset').send({ token, password: 'short' }).expect(400);
      await ctx
        .http()
        .post('/auth/password/reset')
        .send({ token, password: 'A-much-better-passphrase' })
        .expect(204);
      await ctx
        .http()
        .post('/auth/password/reset')
        .send({ token, password: 'Another-passphrase-2' })
        .expect(400);

      await jar.apply(ctx.http().get('/auth/me')).expect(401);
      const login = await ctx
        .http()
        .post('/auth/login')
        .send({ portal: 'internal', email: user.email, password: 'A-much-better-passphrase' })
        .expect(200);
      expect(login.body.status).toBe('mfa_required');
    });
  });

  it('writes audit entries for sign-ins and failures without secrets', async () => {
    const rows = await ctx.prisma.auditLog.findMany({
      where: { action: { in: ['auth.login.succeeded', 'auth.login.failed'] } },
    });
    expect(rows.some((r) => r.action === 'auth.login.succeeded')).toBe(true);
    expect(rows.some((r) => r.action === 'auth.login.failed')).toBe(true);
    expect(
      JSON.stringify(rows, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)),
    ).not.toMatch(/password"?\s*:\s*"[^"]/i);
    expect(rows.every((r) => r.requestId)).toBe(true);
  });
});
