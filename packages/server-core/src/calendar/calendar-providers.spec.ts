import { CalendarClient, CalendarProviderError, idTokenEmail } from './calendar-providers';

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: { status: number; body?: unknown }[]) {
  const calls: Call[] = [];
  const fn = ((url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const r = responses.shift() ?? { status: 200, body: {} };
    return Promise.resolve(
      new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status }),
    );
  }) as typeof fetch;
  return { fn, calls };
}

const config = { clientId: 'cid', clientSecret: 'secret', redirectUri: 'https://api.x/cb' };
const event = {
  title: 'Interview: Asha Rao',
  description: 'Round 1',
  start: new Date('2026-12-20T05:30:00Z'),
  end: new Date('2026-12-20T06:30:00Z'),
  location: 'https://meet.example.com/x',
  timeZone: 'Asia/Kolkata',
};

describe('CalendarClient', () => {
  it('asks Google for offline access with only calendar scopes', () => {
    const url = new URL(new CalendarClient('google', config).authorizeUrl('st8'));
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('state')).toBe('st8');
    expect(url.searchParams.get('scope')).toContain('calendar.events');
  });

  it('exchanges a code and reads the account email from the id token', async () => {
    const idToken = `x.${Buffer.from(JSON.stringify({ email: 'k@x.in' })).toString('base64url')}.y`;
    const { fn, calls } = fakeFetch([
      {
        status: 200,
        body: { access_token: 'at', refresh_token: 'rt', expires_in: 60, id_token: idToken },
      },
    ]);
    const tokens = await new CalendarClient('google', config, {}, fn).exchangeCode('c0de');
    expect(tokens).toMatchObject({ accessToken: 'at', refreshToken: 'rt', accountEmail: 'k@x.in' });
    expect(calls[0]?.init.body as string).toContain('code=c0de');
  });

  it('marks a revoked grant as needing a new connection', async () => {
    const { fn } = fakeFetch([{ status: 400, body: { error: 'invalid_grant' } }]);
    await expect(
      new CalendarClient('microsoft', config, {}, fn).refresh('old'),
    ).rejects.toMatchObject({
      reconnect: true,
    });
  });

  it('creates, then updates, a Google event', async () => {
    const { fn, calls } = fakeFetch([
      { status: 200, body: { id: 'ev1' } },
      { status: 200, body: { id: 'ev1' } },
    ]);
    const client = new CalendarClient('google', config, { api: 'https://g.test' }, fn);
    expect(await client.upsertEvent('at', event, null)).toBe('ev1');
    expect(await client.upsertEvent('at', event, 'ev1')).toBe('ev1');
    expect(calls.map((c) => `${String(c.init.method)} ${c.url}`)).toEqual([
      'POST https://g.test/calendar/v3/calendars/primary/events',
      'PUT https://g.test/calendar/v3/calendars/primary/events/ev1',
    ]);
  });

  it('treats an event already gone as deleted', async () => {
    const { fn } = fakeFetch([{ status: 404, body: { error: { message: 'Not Found' } } }]);
    await expect(
      new CalendarClient('microsoft', config, {}, fn).deleteEvent('at', 'ev1'),
    ).resolves.toBeUndefined();
  });

  it('reads busy times from Graph, skipping free slots', async () => {
    const { fn } = fakeFetch([
      {
        status: 200,
        body: {
          value: [
            {
              scheduleItems: [
                {
                  status: 'busy',
                  start: { dateTime: '2026-12-20T05:00:00' },
                  end: { dateTime: '2026-12-20T06:00:00' },
                },
                {
                  status: 'free',
                  start: { dateTime: '2026-12-20T07:00:00' },
                  end: { dateTime: '2026-12-20T08:00:00' },
                },
              ],
            },
          ],
        },
      },
    ]);
    const busy = await new CalendarClient('microsoft', config, {}, fn).busy(
      'at',
      new Date('2026-12-20T00:00:00Z'),
      new Date('2026-12-21T00:00:00Z'),
      'k@x.in',
    );
    expect(busy).toEqual([
      { start: new Date('2026-12-20T05:00:00Z'), end: new Date('2026-12-20T06:00:00Z') },
    ]);
  });

  it('reports API errors with their status', async () => {
    const { fn } = fakeFetch([{ status: 401, body: { error: { message: 'expired' } } }]);
    const err = await new CalendarClient('google', config, {}, fn)
      .upsertEvent('at', event, null)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CalendarProviderError);
    expect(err).toMatchObject({ status: 401, reconnect: true });
  });

  it('reads no email from a broken id token', () => {
    expect(idTokenEmail('nope')).toBeNull();
  });
});
