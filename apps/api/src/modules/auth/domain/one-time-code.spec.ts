import { OTP_POLICY } from './auth-policy';
import {
  checkChallenge,
  normalizeDestination,
  parseLinkToken,
  resendWaitSeconds,
} from './one-time-code';

const now = new Date('2026-11-29T10:00:00Z');

describe('normalizeDestination', () => {
  it.each([
    ['9876543210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
    ['098765-43210', '+919876543210'],
  ])('normalises Indian mobile %s', (raw, expected) => {
    expect(normalizeDestination('sms', raw)).toBe(expected);
  });

  it.each(['12345', 'abcdefghij', '+91 1123456789'])('rejects %s for SMS', (raw) => {
    expect(normalizeDestination('sms', raw)).toBeNull();
  });

  it('lower-cases email and rejects malformed ones', () => {
    expect(normalizeDestination('email', '  Riya.S@Example.COM ')).toBe('riya.s@example.com');
    expect(normalizeDestination('email', 'riya@')).toBeNull();
    expect(normalizeDestination('email', 'riya example.com')).toBeNull();
  });
});

describe('checkChallenge', () => {
  const open = {
    expiresAt: new Date(now.getTime() + 60_000),
    consumedAt: null,
    attempts: 0,
    maxAttempts: OTP_POLICY.maxAttempts,
  };

  it('allows an open challenge', () => {
    expect(checkChallenge(open, now)).toBe('ok');
  });

  it('expires missing, used and timed-out challenges', () => {
    expect(checkChallenge(null, now)).toBe('expired');
    expect(checkChallenge({ ...open, consumedAt: now }, now)).toBe('expired');
    expect(checkChallenge({ ...open, expiresAt: now }, now)).toBe('expired');
  });

  it('locks after the maximum number of wrong codes', () => {
    expect(checkChallenge({ ...open, attempts: OTP_POLICY.maxAttempts }, now)).toBe('exhausted');
  });
});

describe('resendWaitSeconds', () => {
  it('is zero for the first code or after the cooldown', () => {
    expect(resendWaitSeconds(null, now)).toBe(0);
    expect(resendWaitSeconds(new Date(now.getTime() - 31_000), now)).toBe(0);
  });

  it('counts down inside the cooldown', () => {
    expect(resendWaitSeconds(new Date(now.getTime() - 10_000), now)).toBe(20);
  });
});

describe('parseLinkToken', () => {
  const id = '01M8K68TKB89Q1K68QV6ED8RYM';
  const secret = 'a'.repeat(43);

  it('splits a well-formed token', () => {
    expect(parseLinkToken(`${id}.${secret}`)).toEqual({ challengeId: id, secret });
  });

  it.each([`${id}${secret}`, `${id}.short`, `not-an-id-at-all-xxxxxxxxxx.${secret}`, ''])(
    'rejects %j',
    (token) => {
      expect(parseLinkToken(token)).toBeNull();
    },
  );
});
