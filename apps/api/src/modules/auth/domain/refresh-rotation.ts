import { SESSION_POLICY } from './auth-policy';

export interface RefreshTokenState {
  expiresAt: Date;
  rotatedAt: Date | null;
  session: { expiresAt: Date; revokedAt: Date | null };
  userActive: boolean;
}

/**
 * What to do with a presented refresh token (docs/lld-api.md §12.1):
 * - rotate:   valid; issue a new pair and retire this one.
 * - conflict: already rotated a moment ago by a parallel request; tell the client to retry
 *             with the cookie it now holds. The session stays alive.
 * - reuse:    already rotated earlier; someone replayed it. Revoke the whole session.
 * - expired:  token, session or user is no longer valid.
 */
export type RefreshDecision = 'rotate' | 'conflict' | 'reuse' | 'expired';

export function decideRefresh(state: RefreshTokenState | null, now: Date): RefreshDecision {
  if (!state) return 'expired';
  if (state.session.revokedAt || state.session.expiresAt <= now || !state.userActive) {
    return 'expired';
  }
  if (state.rotatedAt) {
    const sinceRotation = (now.getTime() - state.rotatedAt.getTime()) / 1000;
    return sinceRotation <= SESSION_POLICY.refreshReuseGraceSeconds ? 'conflict' : 'reuse';
  }
  if (state.expiresAt <= now) return 'expired';
  return 'rotate';
}

/** New refresh tokens never outlive their session. */
export function nextRefreshExpiry(now: Date, sessionExpiresAt: Date): Date {
  const sliding = new Date(now.getTime() + SESSION_POLICY.refreshTokenSeconds * 1000);
  return sliding < sessionExpiresAt ? sliding : sessionExpiresAt;
}
