import { ApiError, Http } from './http';

type Call = { url: string; method: string; headers: Record<string, string> };

/** Scripted fetch: answers per "METHOD path" from queues and records every call. */
function fakeFetch(script: Record<string, Array<() => Response>>) {
  const calls: Call[] = [];
  const impl = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = init?.method ?? 'GET';
    calls.push({
      url: url.toString(),
      method,
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    const queue = script[`${method} ${url.pathname}`];
    const next = queue?.shift();
    if (!next) throw new Error(`Unexpected ${method} ${url.pathname}`);
    return Promise.resolve(next());
  };
  return { impl, calls };
}

const json = (status: number, body: unknown) => () =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const empty = (status: number) => () => new Response(null, { status });
/** A browser that holds a session has the readable CSRF cookie. */
const signedIn = (name: string) => (name === 'rp_csrf' ? 'csrf-abc' : undefined);

const unauthorized = json(401, {
  error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue', requestId: 'r1' },
});

describe('Http', () => {
  it('sends cookies and adds the CSRF header only on state-changing requests', async () => {
    const { impl, calls } = fakeFetch({
      'GET /auth/me': [json(200, { ok: true })],
      'POST /auth/sessions/revoke-all': [empty(204)],
    });
    const http = new Http({
      baseUrl: 'http://api.test',
      fetchImpl: impl,
      readCookie: () => 'csrf-123',
    });

    await http.request('GET', '/auth/me');
    await http.request('POST', '/auth/sessions/revoke-all');

    expect(calls[0]?.headers['X-CSRF-Token']).toBeUndefined();
    expect(calls[1]?.headers['X-CSRF-Token']).toBe('csrf-123');
  });

  it('turns the error envelope into an ApiError', async () => {
    const { impl } = fakeFetch({
      'POST /auth/login': [
        json(429, {
          error: {
            code: 'ACCOUNT_LOCKED',
            message: 'Too many failed attempts',
            details: { retryAfterSeconds: 120 },
            requestId: 'req-9',
          },
        }),
      ],
    });
    const http = new Http({ baseUrl: 'http://api.test', fetchImpl: impl });
    const error = await http
      .request('POST', '/auth/login', {}, { refreshOnUnauthorized: false })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'ACCOUNT_LOCKED', requestId: 'req-9' });
    expect((error as ApiError).retryAfterSeconds).toBe(120);
  });

  it('refreshes once for many concurrent 401s and retries each request', async () => {
    const { impl, calls } = fakeFetch({
      'GET /a': [unauthorized, json(200, 'a')],
      'GET /b': [unauthorized, json(200, 'b')],
      'GET /c': [unauthorized, json(200, 'c')],
      'POST /auth/refresh': [json(200, { status: 'authenticated' })],
    });
    const http = new Http({ baseUrl: 'http://api.test', fetchImpl: impl, readCookie: signedIn });

    const results = await Promise.all(['/a', '/b', '/c'].map((p) => http.request('GET', p)));
    expect(results).toEqual(['a', 'b', 'c']);
    expect(calls.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('treats a refresh race with another tab (409) as success and retries', async () => {
    const { impl } = fakeFetch({
      'GET /auth/me': [unauthorized, json(200, { user: 1 })],
      'POST /auth/refresh': [
        json(409, { error: { code: 'REFRESH_CONFLICT', message: 'x', requestId: 'r' } }),
      ],
    });
    const http = new Http({ baseUrl: 'http://api.test', fetchImpl: impl, readCookie: signedIn });
    await expect(http.request('GET', '/auth/me')).resolves.toEqual({ user: 1 });
  });

  it('reports an expired session once refresh fails', async () => {
    const onSessionExpired = jest.fn();
    const { impl } = fakeFetch({
      'GET /auth/me': [unauthorized],
      'POST /auth/refresh': [
        json(401, { error: { code: 'SESSION_EXPIRED', message: 'x', requestId: 'r' } }),
      ],
    });
    const http = new Http({
      baseUrl: 'http://api.test',
      fetchImpl: impl,
      onSessionExpired,
      readCookie: signedIn,
    });
    await expect(http.request('GET', '/auth/me')).rejects.toMatchObject({ status: 401 });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('treats a 401 without any session as signed out: no refresh, no expiry callback', async () => {
    const onSessionExpired = jest.fn();
    const { impl, calls } = fakeFetch({ 'GET /auth/me': [unauthorized] });
    const http = new Http({ baseUrl: 'http://api.test', fetchImpl: impl, onSessionExpired });
    await expect(http.request('GET', '/auth/me')).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('does not refresh for sign-in endpoints, where 401 means wrong credentials', async () => {
    const { impl, calls } = fakeFetch({
      'POST /auth/login': [
        json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r' } }),
      ],
    });
    const http = new Http({ baseUrl: 'http://api.test', fetchImpl: impl });
    await expect(
      http.request('POST', '/auth/login', {}, { refreshOnUnauthorized: false }),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(calls).toHaveLength(1);
  });

  it('encodes query parameters and skips empty ones', async () => {
    const { impl, calls } = fakeFetch({ 'GET /admin/users': [json(200, [])] });
    const http = new Http({ baseUrl: 'http://api.test', fetchImpl: impl });
    await http.request('GET', '/admin/users', undefined, {
      query: { q: 'neha k', status: undefined, limit: 25 },
    });
    expect(calls[0]?.url).toBe('http://api.test/admin/users?q=neha+k&limit=25');
  });
});
