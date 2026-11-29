import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { AuthErrorCode } from '@recruit/contracts';
import { AppError, sha256Hex, safeEqualHex } from '@recruit/server-core';
import type { Request } from 'express';
import { COOKIES, CSRF_HEADER } from './auth-cookies';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit CSRF protection for cookie sessions (NFR Security). Any state-changing request
 * that carries our session cookies must echo the `rp_csrf` cookie in the X-CSRF-Token header.
 * A cross-site page can make the browser send cookies but cannot read them to set the header.
 * Requests authenticated with a Bearer header are not affected.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (req.headers.authorization?.startsWith('Bearer ')) return true;

    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const usesSessionCookies = Boolean(cookies[COOKIES.access] || cookies[COOKIES.refresh]);
    if (!usesSessionCookies) return true;

    const expected = cookies[COOKIES.csrf];
    const header = req.headers[CSRF_HEADER];
    const presented = Array.isArray(header) ? header[0] : header;
    if (!expected || !presented || !safeEqualHex(sha256Hex(expected), sha256Hex(presented))) {
      throw new AppError(
        AuthErrorCode.CSRF_TOKEN_INVALID,
        'Security check failed. Reload the page and try again.',
        {
          status: HttpStatus.FORBIDDEN,
        },
      );
    }
    return true;
  }
}
