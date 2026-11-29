import { Injectable } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { CookieOptions, Response } from 'express';
import type { ApiEnv } from '../../../config/env';
import type { IssuedSession } from '../application/session.service';

export const COOKIES = {
  access: 'rp_at',
  refresh: 'rp_rt',
  /** Readable by the portals' JavaScript; echoed back in the X-CSRF-Token header. */
  csrf: 'rp_csrf',
} as const;

export const CSRF_HEADER = 'x-csrf-token';

/** The refresh cookie is only ever sent to /auth/refresh and /auth/logout. */
const REFRESH_PATH = '/auth';

/**
 * Session cookies (docs/lld-api.md §12.1): httpOnly + Secure + SameSite=Lax for the tokens;
 * the CSRF token cookie is not httpOnly by design (double-submit pattern).
 */
@Injectable()
export class AuthCookies {
  constructor(@InjectEnv() private readonly env: ApiEnv) {}

  set(res: Response, session: IssuedSession): void {
    const now = Date.now();
    res.cookie(COOKIES.access, session.accessToken, {
      ...this.base(),
      httpOnly: true,
      path: '/',
      maxAge: session.accessExpiresAt.getTime() - now,
    });
    res.cookie(COOKIES.refresh, session.refreshToken, {
      ...this.base(),
      httpOnly: true,
      path: REFRESH_PATH,
      maxAge: session.refreshExpiresAt.getTime() - now,
    });
    res.cookie(COOKIES.csrf, session.csrfToken, {
      ...this.base(),
      httpOnly: false,
      path: '/',
      maxAge: session.refreshExpiresAt.getTime() - now,
    });
  }

  clear(res: Response): void {
    res.clearCookie(COOKIES.access, { ...this.base(), httpOnly: true, path: '/' });
    res.clearCookie(COOKIES.refresh, { ...this.base(), httpOnly: true, path: REFRESH_PATH });
    res.clearCookie(COOKIES.csrf, { ...this.base(), httpOnly: false, path: '/' });
  }

  private base(): CookieOptions {
    return {
      secure: this.env.COOKIE_SECURE,
      sameSite: 'lax',
      ...(this.env.COOKIE_DOMAIN ? { domain: this.env.COOKIE_DOMAIN } : {}),
    };
  }
}
