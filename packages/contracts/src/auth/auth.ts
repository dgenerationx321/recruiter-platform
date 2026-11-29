import { z } from 'zod';
import type { PermissionMap } from '../iam/permissions';
import type { UserType } from '../iam/roles';

/** Staff and client users sign in with a password (+ TOTP); candidates use a one-time code. */
export const PasswordPortalSchema = z.enum(['internal', 'client']);
export type PasswordPortal = z.infer<typeof PasswordPortalSchema>;

export const EmailSchema = z
  .email()
  .max(254)
  .transform((value) => value.trim().toLowerCase());

/** NFR Security: long passphrases over composition rules (NIST SP 800-63B). */
export const PasswordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use at most 128 characters')
  .refine((value) => value.trim().length >= 10, 'Use at least 10 non-space characters');

export const TotpCodeSchema = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code');
export const OtpCodeSchema = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code');

// ── Password login (internal and client portals) ──

export const LoginRequestSchema = z.object({
  portal: PasswordPortalSchema,
  email: EmailSchema,
  // Not PasswordSchema: an old password that predates the policy must still be checkable.
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export interface AuthenticatedUser {
  id: string;
  userType: UserType;
  orgId: string | null;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  mfaEnabled: boolean;
}

/** Login and every step after it answer with one of these. */
export type AuthResult =
  | { status: 'authenticated'; user: AuthenticatedUser }
  /** Password accepted; submit a TOTP code with this token to /auth/mfa/verify. */
  | { status: 'mfa_required'; challengeToken: string }
  /** Password accepted but 2FA is not set up yet: /auth/mfa/setup then /auth/mfa/confirm. */
  | { status: 'mfa_setup_required'; setupToken: string };

export const MfaVerifyRequestSchema = z.object({
  challengeToken: z.string().min(1),
  code: TotpCodeSchema,
});
export type MfaVerifyRequest = z.infer<typeof MfaVerifyRequestSchema>;

export const MfaSetupRequestSchema = z.object({ setupToken: z.string().min(1) });
export type MfaSetupRequest = z.infer<typeof MfaSetupRequestSchema>;

export interface MfaSetupResponse {
  /** Base32 secret for manual entry. */
  secret: string;
  /** otpauth:// URI; the UI renders it as a QR code. */
  otpauthUrl: string;
}

export const MfaConfirmRequestSchema = z.object({
  setupToken: z.string().min(1),
  code: TotpCodeSchema,
});
export type MfaConfirmRequest = z.infer<typeof MfaConfirmRequestSchema>;

// ── One-time code login (candidates) ──

export const OtpChannelSchema = z.enum(['sms', 'email']);
export type OtpChannel = z.infer<typeof OtpChannelSchema>;

export const OtpSendRequestSchema = z.object({
  channel: OtpChannelSchema,
  /** Mobile number (Indian numbers may omit +91) or email, matching the channel. */
  destination: z.string().trim().min(3).max(254),
});
export type OtpSendRequest = z.infer<typeof OtpSendRequestSchema>;

export interface OtpSendResponse {
  challengeId: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export const OtpVerifyRequestSchema = z.object({
  challengeId: z.string().length(26),
  code: OtpCodeSchema,
});
export type OtpVerifyRequest = z.infer<typeof OtpVerifyRequestSchema>;

// ── Invites and password reset ──

export const AcceptInviteRequestSchema = z.object({
  token: z.string().min(20).max(200),
  password: PasswordSchema,
  fullName: z.string().trim().min(1).max(150).optional(),
});
export type AcceptInviteRequest = z.infer<typeof AcceptInviteRequestSchema>;

export const ForgotPasswordRequestSchema = z.object({
  portal: PasswordPortalSchema,
  email: EmailSchema,
});
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

export const ResetPasswordRequestSchema = z.object({
  token: z.string().min(20).max(200),
  password: PasswordSchema,
});
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

// ── Current user and sessions ──

export interface MeResponse {
  user: AuthenticatedUser;
  roles: { key: string; name: string }[];
  permissions: PermissionMap;
  sessionId: string;
}

export interface SessionSummary {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

/** Login methods the candidate site should offer; reflects admin settings. */
export interface LoginMethodsResponse {
  candidate: CandidateLoginSettings;
}

// ── Admin-controlled settings ──

/**
 * Which one-time-code channels candidates may use. SMS is optional (an SMS provider may never
 * be adopted); at least one channel must stay on.
 */
export const CandidateLoginSettingsSchema = z
  .object({
    smsOtp: z.boolean(),
    emailOtp: z.boolean(),
  })
  .refine((value) => value.smsOtp || value.emailOtp, {
    message: 'Keep at least one candidate login method enabled',
  });
export type CandidateLoginSettings = z.infer<typeof CandidateLoginSettingsSchema>;

export const DEFAULT_CANDIDATE_LOGIN_SETTINGS: CandidateLoginSettings = {
  smsOtp: false,
  emailOtp: true,
};

export const SETTING_KEYS = {
  candidateLogin: 'auth.candidate_login',
} as const;

/** Auth error codes the UI branches on. */
export const AuthErrorCode = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  INVALID_CODE: 'INVALID_CODE',
  CODE_EXPIRED: 'CODE_EXPIRED',
  TOO_MANY_ATTEMPTS: 'TOO_MANY_ATTEMPTS',
  LOGIN_METHOD_DISABLED: 'LOGIN_METHOD_DISABLED',
  INVALID_DESTINATION: 'INVALID_DESTINATION',
  INVALID_TOKEN: 'INVALID_TOKEN',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  REFRESH_CONFLICT: 'REFRESH_CONFLICT',
  CSRF_TOKEN_INVALID: 'CSRF_TOKEN_INVALID',
} as const;
