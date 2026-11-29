import { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Candidate one-time-code sign-in (e2e)', () => {
  let ctx: TestContext;
  let admin: CookieJar;

  beforeAll(async () => {
    ctx = await TestContext.create();
    admin = await ctx.signIn(await ctx.createUser({ roleKey: 'super_admin' }));
  });

  afterAll(async () => {
    await ctx.close();
  });

  const setMethods = (body: { smsOtp: boolean; emailOtp: boolean }) =>
    admin.apply(ctx.http().put('/admin/settings/candidate-login')).send(body);

  it('offers email OTP by default and keeps SMS off until an admin enables it', async () => {
    const methods = await ctx.http().get('/public/auth/methods').expect(200);
    expect(methods.body).toEqual({ candidate: { smsOtp: false, emailOtp: true } });

    const sms = await ctx
      .http()
      .post('/public/auth/otp/send')
      .send({ channel: 'sms', destination: '9876543210' })
      .expect(403);
    expect(sms.body.error.code).toBe('LOGIN_METHOD_DISABLED');
  });

  it('signs a new candidate up by email code and grants the candidate role', async () => {
    const sent = await ctx
      .http()
      .post('/public/auth/otp/send')
      .send({ channel: 'email', destination: '  Riya.Sharma@Example.com ' })
      .expect(202);
    expect(sent.body).toEqual({
      challengeId: expect.stringMatching(/^[0-9A-Z]{26}$/),
      expiresInSeconds: 600,
      resendAfterSeconds: 30,
    });
    const outbox = await ctx.prisma.outboxEvent.findFirstOrThrow({
      where: { eventType: 'auth.otp_requested' },
    });
    // The event carries only the challenge ID, never the code or the address.
    expect(outbox.payload).toMatchObject({ v: 1, challengeId: sent.body.challengeId });
    expect(JSON.stringify(outbox.payload)).not.toMatch(/riya|@/i);

    const resend = await ctx
      .http()
      .post('/public/auth/otp/send')
      .send({ channel: 'email', destination: 'riya.sharma@example.com' })
      .expect(429);
    expect(resend.body.error.details.retryAfterSeconds).toBeGreaterThan(0);

    const code = await ctx.challengeSecret(sent.body.challengeId);
    const wrongCode = code === '000000' ? '111111' : '000000';
    const wrong = await ctx
      .http()
      .post('/public/auth/otp/verify')
      .send({ challengeId: sent.body.challengeId, code: wrongCode })
      .expect(400);
    expect(wrong.body.error).toMatchObject({ code: 'INVALID_CODE', details: { attemptsLeft: 4 } });

    const ok = await ctx
      .http()
      .post('/public/auth/otp/verify')
      .send({ challengeId: sent.body.challengeId, code })
      .expect(200);
    expect(ok.body.status).toBe('authenticated');
    expect(ok.body.user).toMatchObject({
      userType: 'candidate',
      orgId: null,
      email: 'riya.sharma@example.com',
    });

    const jar = new CookieJar().store(ok);
    const me = await jar.apply(ctx.http().get('/auth/me')).expect(200);
    expect(me.body.permissions).toEqual({
      'candidates.self.manage': 'own',
      'offers.offer.read': 'own',
    });

    // A code works once.
    await ctx
      .http()
      .post('/public/auth/otp/verify')
      .send({ challengeId: sent.body.challengeId, code })
      .expect(400);
  });

  it('signs a returning candidate into the same account', async () => {
    const send = async () =>
      ctx
        .http()
        .post('/public/auth/otp/send')
        .send({ channel: 'email', destination: 'arjun@example.com' })
        .expect(202);
    const first = await send();
    const firstLogin = await ctx
      .http()
      .post('/public/auth/otp/verify')
      .send({
        challengeId: first.body.challengeId,
        code: await ctx.challengeSecret(first.body.challengeId),
      })
      .expect(200);

    await ctx.redis.flushdb(); // skip the resend cooldown counters
    await ctx.prisma.authChallenge.updateMany({
      data: { createdAt: new Date(Date.now() - 60_000) },
    });
    const second = await send();
    const secondLogin = await ctx
      .http()
      .post('/public/auth/otp/verify')
      .send({
        challengeId: second.body.challengeId,
        code: await ctx.challengeSecret(second.body.challengeId),
      })
      .expect(200);
    expect(secondLogin.body.user.id).toBe(firstLogin.body.user.id);
  });

  it('locks a code after 5 wrong attempts', async () => {
    const sent = await ctx
      .http()
      .post('/public/auth/otp/send')
      .send({ channel: 'email', destination: 'brute@example.com' })
      .expect(202);
    const code = await ctx.challengeSecret(sent.body.challengeId);
    const wrong = code === '123456' ? '654321' : '123456';
    for (let i = 0; i < 4; i++) {
      await ctx
        .http()
        .post('/public/auth/otp/verify')
        .send({ challengeId: sent.body.challengeId, code: wrong })
        .expect(400);
    }
    const fifth = await ctx
      .http()
      .post('/public/auth/otp/verify')
      .send({ challengeId: sent.body.challengeId, code: wrong })
      .expect(429);
    expect(fifth.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    // Even the right code is refused now.
    await ctx
      .http()
      .post('/public/auth/otp/verify')
      .send({ challengeId: sent.body.challengeId, code })
      .expect(429);
  });

  describe('admin control of sign-in methods', () => {
    it('only admins with platform-wide settings permission can change them', async () => {
      const recruiter = await ctx.signIn(await ctx.createUser({ roleKey: 'recruiter' }));
      const res = await recruiter
        .apply(ctx.http().put('/admin/settings/candidate-login'))
        .send({ smsOtp: true, emailOtp: true })
        .expect(403);
      expect(res.body.error).toMatchObject({
        code: 'FORBIDDEN',
        details: { permission: 'settings.setting.manage' },
      });
    });

    it('refuses to switch every method off', async () => {
      const res = await setMethods({ smsOtp: false, emailOtp: false }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('switching to SMS-only takes effect immediately, including for codes already sent', async () => {
      const pending = await ctx
        .http()
        .post('/public/auth/otp/send')
        .send({ channel: 'email', destination: 'pending@example.com' })
        .expect(202);

      await setMethods({ smsOtp: true, emailOtp: false }).expect(200);
      expect((await ctx.http().get('/public/auth/methods')).body.candidate).toEqual({
        smsOtp: true,
        emailOtp: false,
      });

      const late = await ctx
        .http()
        .post('/public/auth/otp/verify')
        .send({
          challengeId: pending.body.challengeId,
          code: await ctx.challengeSecret(pending.body.challengeId),
        })
        .expect(403);
      expect(late.body.error.code).toBe('LOGIN_METHOD_DISABLED');

      await ctx
        .http()
        .post('/public/auth/otp/send')
        .send({ channel: 'email', destination: 'new@example.com' })
        .expect(403);

      const sms = await ctx
        .http()
        .post('/public/auth/otp/send')
        .send({ channel: 'sms', destination: '+91 98765 43210' })
        .expect(202);
      const challenge = await ctx.prisma.authChallenge.findUniqueOrThrow({
        where: { id: sms.body.challengeId },
      });
      expect(challenge.target).toBe('+919876543210');

      const login = await ctx
        .http()
        .post('/public/auth/otp/verify')
        .send({
          challengeId: sms.body.challengeId,
          code: await ctx.challengeSecret(sms.body.challengeId),
        })
        .expect(200);
      expect(login.body.user).toMatchObject({ userType: 'candidate', phone: '+919876543210' });

      const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'settings.updated' } });
      expect(audit?.after).toMatchObject({ smsOtp: true, emailOtp: false });

      await setMethods({ smsOtp: false, emailOtp: true }).expect(200);
    });

    it('rejects numbers that cannot receive SMS', async () => {
      await setMethods({ smsOtp: true, emailOtp: true }).expect(200);
      const res = await ctx
        .http()
        .post('/public/auth/otp/send')
        .send({ channel: 'sms', destination: '+91 11 2345 6789' })
        .expect(400);
      expect(res.body.error.code).toBe('INVALID_DESTINATION');
    });
  });
});
