/** Session and token lifetimes (docs/lld-api.md §12.1). */
export const SESSION_POLICY = {
  accessTokenSeconds: 15 * 60,
  refreshTokenSeconds: 30 * 24 * 60 * 60,
  /** Hard cap on a session however often it is refreshed. */
  sessionMaxSeconds: 90 * 24 * 60 * 60,
  /**
   * Two tabs refreshing at once both present the same token; the slower one arrives just after
   * rotation. Inside this window that is a race, not theft, and must not log the user out.
   */
  refreshReuseGraceSeconds: 10,
  mfaChallengeSeconds: 5 * 60,
  mfaSetupSeconds: 15 * 60,
} as const;

/** One-time codes for candidate sign-in. */
export const OTP_POLICY = {
  length: 6,
  ttlSeconds: 10 * 60,
  maxAttempts: 5,
  resendAfterSeconds: 30,
} as const;

export const LINK_POLICY = {
  inviteSeconds: 7 * 24 * 60 * 60,
  passwordResetSeconds: 60 * 60,
} as const;

/** Rate limits: [limit, windowSeconds] (NFR Security). */
export const RATE_LIMITS = {
  loginFailuresPerAccount: [5, 15 * 60],
  loginAttemptsPerIp: [50, 15 * 60],
  mfaFailuresPerUser: [5, 15 * 60],
  otpPerDestination: [5, 60 * 60],
  otpPerIp: [20, 60 * 60],
  passwordResetPerAccount: [3, 60 * 60],
} as const satisfies Record<string, readonly [number, number]>;
