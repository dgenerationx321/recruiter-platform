import { Injectable, NestMiddleware } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { RequestContext } from './request-context';
import { resolveRequestId } from './request-id';

type ExpressLikeRequest = IncomingMessage & { ip?: string };

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: ExpressLikeRequest, res: ServerResponse, next: (error?: unknown) => void): void {
    const requestId = resolveRequestId(req, res);
    const userAgent = req.headers['user-agent']?.slice(0, 500);
    // Express resolves req.ip through `trust proxy`, so it is the client IP behind the LB.
    const ip = req.ip ?? req.socket.remoteAddress ?? undefined;
    RequestContext.run({ requestId, ip, userAgent }, () => next());
  }
}
