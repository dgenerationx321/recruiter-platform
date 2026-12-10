import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CookieJar } from './support/cookie-jar';
import { TestContext } from './support/test-context';

describe('Calendar connections (e2e)', () => {
  let ctx: TestContext;
  let server: Server;
  let recruiter: CookieJar;
  let recruiterId: string;
  const saved: Record<string, string | undefined> = {};
  const KEYS = [
    'GOOGLE_CALENDAR_CLIENT_ID',
    'GOOGLE_CALENDAR_CLIENT_SECRET',
    'CALENDAR_OAUTH_REDIRECT_BASE',
    'GOOGLE_CALENDAR_API_URL',
    'GOOGLE_OAUTH_TOKEN_URL',
    'CORS_ORIGINS',
  ];

  beforeAll(async () => {
    server = createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/token') {
        const idToken = `x.${Buffer.from(JSON.stringify({ email: 'kavya@agency.example.com' })).toString('base64url')}.y`;
        res.end(
          JSON.stringify({
            access_token: 'at-1',
            refresh_token: 'rt-1',
            expires_in: 3600,
            id_token: idToken,
          }),
        );
      } else {
        res.end(
          JSON.stringify({
            calendars: {
              primary: { busy: [{ start: '2026-12-20T05:00:00Z', end: '2026-12-20T06:00:00Z' }] },
            },
          }),
        );
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const k of KEYS) saved[k] = process.env[k];
    Object.assign(process.env, {
      GOOGLE_CALENDAR_CLIENT_ID: 'cid',
      GOOGLE_CALENDAR_CLIENT_SECRET: 'secret',
      CALENDAR_OAUTH_REDIRECT_BASE: 'http://localhost:4000',
      GOOGLE_CALENDAR_API_URL: base,
      GOOGLE_OAUTH_TOKEN_URL: `${base}/token`,
      CORS_ORIGINS: 'http://localhost:3002',
    });
    ctx = await TestContext.create();
    const user = await ctx.createUser({ roleKey: 'recruiter' });
    recruiterId = user.id;
    recruiter = await ctx.signIn(user);
  });

  afterAll(async () => {
    await ctx.close();
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    await new Promise((resolve) => server.close(resolve));
  });

  it('offers only the providers this site has credentials for', async () => {
    const res = await recruiter.apply(ctx.http().get('/me/calendar-connections')).expect(200);
    expect(res.body).toEqual([
      { provider: 'google', configured: true, connection: null },
      { provider: 'microsoft', configured: false, connection: null },
    ]);
    await recruiter
      .apply(ctx.http().post('/me/calendar-connections/microsoft'))
      .send({ returnTo: 'http://localhost:3002/account/security' })
      .expect(409);
  });

  it('connects Google through the consent page and stores the grant encrypted', async () => {
    await recruiter
      .apply(ctx.http().post('/me/calendar-connections/google'))
      .send({ returnTo: 'https://evil.example.com/' })
      .expect(400);
    const start = await recruiter
      .apply(ctx.http().post('/me/calendar-connections/google'))
      .send({ returnTo: 'http://localhost:3002/account/security' })
      .expect(200);
    const auth = new URL(start.body.authUrl as string);
    expect(auth.searchParams.get('redirect_uri')).toBe(
      'http://localhost:4000/public/calendar-oauth/google/callback',
    );
    const state = auth.searchParams.get('state') ?? '';

    await ctx.http().get('/public/calendar-oauth/google/callback?state=wrong&code=x').expect(400);
    const back = await ctx
      .http()
      .get(`/public/calendar-oauth/google/callback?state=${state}&code=auth-code`)
      .expect(302);
    expect(back.headers.location).toBe('http://localhost:3002/account/security?calendar=connected');
    // A state works once.
    await ctx
      .http()
      .get(`/public/calendar-oauth/google/callback?state=${state}&code=auth-code`)
      .expect(400);

    const row = await ctx.prisma.calendarConnection.findFirstOrThrow({
      where: { userId: recruiterId },
    });
    expect(row).toMatchObject({ provider: 'google', accountEmail: 'kavya@agency.example.com' });
    expect(row.refreshTokenEnc).not.toContain('rt-1');
    expect(
      await ctx.prisma.outboxEvent.count({
        where: { eventType: 'calendar.connected', aggregateId: row.id },
      }),
    ).toBe(1);
    const list = await recruiter.apply(ctx.http().get('/me/calendar-connections')).expect(200);
    expect(list.body[0].connection).toMatchObject({
      accountEmail: 'kavya@agency.example.com',
      status: 'active',
    });
  });

  it('shows busy blocks for scheduling, and nothing for people without a calendar', async () => {
    const other = await ctx.createUser({ roleKey: 'recruiter' });
    const res = await recruiter
      .apply(
        ctx
          .http()
          .get(
            `/me/calendar-connections/busy?userIds=${recruiterId},${other.id}&from=2026-12-20T00:00:00Z&to=2026-12-21T00:00:00Z`,
          ),
      )
      .expect(200);
    expect(res.body).toEqual([
      {
        userId: recruiterId,
        connected: true,
        busy: [{ start: '2026-12-20T05:00:00.000Z', end: '2026-12-20T06:00:00.000Z' }],
      },
      { userId: other.id, connected: false, busy: [] },
    ]);
  });

  it('disconnects', async () => {
    await recruiter.apply(ctx.http().delete('/me/calendar-connections/google')).expect(204);
    expect(await ctx.prisma.calendarConnection.count({ where: { userId: recruiterId } })).toBe(0);
  });
});
