import { SESSION_POLICY } from './auth-policy';
import { decideRefresh, nextRefreshExpiry, type RefreshTokenState } from './refresh-rotation';

const now = new Date('2026-11-29T10:00:00Z');
const later = (seconds: number) => new Date(now.getTime() + seconds * 1000);
const earlier = (seconds: number) => new Date(now.getTime() - seconds * 1000);

const valid: RefreshTokenState = {
  expiresAt: later(3600),
  rotatedAt: null,
  session: { expiresAt: later(86_400), revokedAt: null },
  userActive: true,
};

describe('decideRefresh', () => {
  it('rotates a valid, unused token', () => {
    expect(decideRefresh(valid, now)).toBe('rotate');
  });

  it('treats unknown tokens as expired', () => {
    expect(decideRefresh(null, now)).toBe('expired');
  });

  it.each([
    ['token expired', { ...valid, expiresAt: earlier(1) }],
    ['session revoked', { ...valid, session: { ...valid.session, revokedAt: earlier(60) } }],
    [
      'session past its hard cap',
      { ...valid, session: { ...valid.session, expiresAt: earlier(1) } },
    ],
    ['user disabled', { ...valid, userActive: false }],
  ])('expires when %s', (_why, state) => {
    expect(decideRefresh(state, now)).toBe('expired');
  });

  it('reports a parallel-tab race inside the grace window without revoking', () => {
    const state = { ...valid, rotatedAt: earlier(SESSION_POLICY.refreshReuseGraceSeconds - 1) };
    expect(decideRefresh(state, now)).toBe('conflict');
  });

  it('detects replay of a token rotated earlier', () => {
    const state = { ...valid, rotatedAt: earlier(SESSION_POLICY.refreshReuseGraceSeconds + 1) };
    expect(decideRefresh(state, now)).toBe('reuse');
  });

  it('prefers "expired" over "reuse" once the session is already revoked', () => {
    const state = {
      ...valid,
      rotatedAt: earlier(3600),
      session: { ...valid.session, revokedAt: earlier(10) },
    };
    expect(decideRefresh(state, now)).toBe('expired');
  });
});

describe('nextRefreshExpiry', () => {
  it('slides by the refresh lifetime', () => {
    expect(nextRefreshExpiry(now, later(365 * 86_400))).toEqual(
      later(SESSION_POLICY.refreshTokenSeconds),
    );
  });

  it('never outlives the session', () => {
    expect(nextRefreshExpiry(now, later(60))).toEqual(later(60));
  });
});
