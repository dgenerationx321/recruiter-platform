import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, RequestContext } from '@recruit/server-core';
import type { Request } from 'express';
import { AuthErrors } from '../domain/auth-errors';
import { RevokedSessions } from '../infra/revoked-sessions';
import { TokenSigner } from '../infra/token-signer';
import { COOKIES } from './auth-cookies';

/** Access token from the session cookie (browsers) or `Authorization: Bearer` (API clients). */
export function readAccessToken(req: Request): { token: string; via: 'cookie' | 'bearer' } | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return { token: header.slice(7).trim(), via: 'bearer' };
  const cookie = (req.cookies as Record<string, string | undefined> | undefined)?.[COOKIES.access];
  return cookie ? { token: cookie, via: 'cookie' } : null;
}

/**
 * Global guard: every route needs a valid, unrevoked access token unless marked @Public().
 * Puts the signed-in actor into the request context for permission checks and repositories.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly signer: TokenSigner,
    private readonly revoked: RevokedSessions,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const presented = readAccessToken(req);
    if (!presented) throw AuthErrors.unauthenticated();

    const claims = await this.signer.verifyAccess(presented.token);
    if (!claims || (await this.revoked.isRevoked(claims.sessionId))) {
      throw AuthErrors.unauthenticated();
    }

    RequestContext.setActor({
      userId: claims.userId,
      userType: claims.userType,
      orgId: claims.orgId,
      sessionId: claims.sessionId,
    });
    return true;
  }
}
