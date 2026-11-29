import { ApiError } from '@recruit/auth-client';

/** A message safe to show for any failure. API messages are written for end users. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    const wait = error.retryAfterSeconds;
    if (wait && (error.code === 'ACCOUNT_LOCKED' || error.code === 'RATE_LIMITED')) {
      return `${error.message.replace(/\.?\s*Try again later\.?$/, '')}. Try again in ${formatWait(wait)}.`;
    }
    if (error.status >= 500) return 'Something went wrong on our side. Please try again.';
    return error.message;
  }
  if (error instanceof TypeError)
    return 'Could not reach TalentBridge. Check your connection and try again.';
  return 'Something went wrong. Please try again.';
}

export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

export function errorCode(error: unknown): string | undefined {
  return error instanceof ApiError ? error.code : undefined;
}

export function attemptsLeft(error: unknown): number | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const value = error.details?.attemptsLeft;
  return typeof value === 'number' ? value : undefined;
}
