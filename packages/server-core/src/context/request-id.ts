import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { REQUEST_ID_HEADER } from '@recruit/contracts';

/** Accept caller-supplied IDs only if they are short and log-safe; anything else is replaced. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

type RequestWithId = IncomingMessage & { id?: unknown };

/**
 * Returns the request's ID, assigning one on first call: reuse req.id, else a valid incoming
 * X-Request-Id, else a new UUID. Also echoes it on the response. Both the logger and the
 * request-context middleware call this, so they agree whichever runs first.
 */
export function resolveRequestId(req: IncomingMessage, res?: ServerResponse): string {
  const request = req as RequestWithId;
  if (typeof request.id === 'string' && request.id) return request.id;

  const incoming = req.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
  const id = candidate && SAFE_REQUEST_ID.test(candidate) ? candidate : randomUUID();

  request.id = id;
  if (res && !res.headersSent) res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}
