import type { OtpChannel } from '@recruit/contracts';
// 'mobile' metadata: isValid() is true only for numbers that can receive SMS.
import { parsePhoneNumberFromString } from 'libphonenumber-js/mobile';
import { OTP_POLICY } from './auth-policy';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalises where a one-time code goes: E.164 mobile numbers (Indian numbers may omit +91)
 * or lower-cased email. Returns null when the value is not usable for the channel.
 */
export function normalizeDestination(channel: OtpChannel, raw: string): string | null {
  const value = raw.trim();
  if (channel === 'email') {
    const email = value.toLowerCase();
    return EMAIL.test(email) && email.length <= 254 ? email : null;
  }
  const phone = parsePhoneNumberFromString(value, 'IN');
  return phone?.isValid() ? phone.number : null;
}

export interface ChallengeState {
  expiresAt: Date;
  consumedAt: Date | null;
  attempts: number;
  maxAttempts: number;
}

export type ChallengeCheck = 'ok' | 'expired' | 'exhausted';

/** Whether a code may still be checked against this challenge. */
export function checkChallenge(challenge: ChallengeState | null, now: Date): ChallengeCheck {
  if (!challenge || challenge.consumedAt || challenge.expiresAt <= now) return 'expired';
  if (challenge.attempts >= challenge.maxAttempts) return 'exhausted';
  return 'ok';
}

/** Seconds a caller must wait before another code may be sent to the same destination. */
export function resendWaitSeconds(lastSentAt: Date | null, now: Date): number {
  if (!lastSentAt) return 0;
  const elapsed = (now.getTime() - lastSentAt.getTime()) / 1000;
  return Math.max(0, Math.ceil(OTP_POLICY.resendAfterSeconds - elapsed));
}

/** Link tokens are `<challengeId>.<secret>`; returns the parts or null if malformed. */
export function parseLinkToken(token: string): { challengeId: string; secret: string } | null {
  const dot = token.indexOf('.');
  if (dot !== 26) return null;
  const challengeId = token.slice(0, dot);
  const secret = token.slice(dot + 1);
  return /^[0-9A-HJKMNP-TV-Z]{26}$/.test(challengeId) && /^[A-Za-z0-9_-]{32,}$/.test(secret)
    ? { challengeId, secret }
    : null;
}
