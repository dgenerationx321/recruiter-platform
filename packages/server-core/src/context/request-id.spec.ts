import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { resolveRequestId } from './request-id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function makeReq(headers: Record<string, string | string[]> = {}): IncomingMessage {
  const req = new IncomingMessage(new Socket());
  req.headers = headers;
  return req;
}

describe('resolveRequestId', () => {
  it('reuses a valid incoming X-Request-Id and echoes it on the response', () => {
    const req = makeReq({ 'x-request-id': 'web-abc.123:1' });
    const res = new ServerResponse(req);
    expect(resolveRequestId(req, res)).toBe('web-abc.123:1');
    expect(res.getHeader('x-request-id')).toBe('web-abc.123:1');
  });

  it.each([
    ['contains spaces', 'a b'],
    ['contains a newline (log injection)', 'abc\n{"level":"error"}'],
    ['is too long', 'x'.repeat(129)],
    ['is empty', ''],
  ])('replaces an incoming ID that %s', (_why, incoming) => {
    expect(resolveRequestId(makeReq({ 'x-request-id': incoming }))).toMatch(UUID);
  });

  it('generates a UUID when no header is sent', () => {
    expect(resolveRequestId(makeReq())).toMatch(UUID);
  });

  it('is stable for the same request (logger and middleware agree)', () => {
    const req = makeReq();
    expect(resolveRequestId(req)).toBe(resolveRequestId(req));
  });
});
