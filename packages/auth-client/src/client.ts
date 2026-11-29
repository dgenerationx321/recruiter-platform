import type {
  AcceptInviteRequest,
  AuthResult,
  CandidateLoginSettings,
  ForgotPasswordRequest,
  LoginMethodsResponse,
  LoginRequest,
  MeResponse,
  MfaConfirmRequest,
  MfaSetupRequest,
  MfaSetupResponse,
  MfaVerifyRequest,
  OtpSendRequest,
  OtpSendResponse,
  OtpVerifyRequest,
  ResetPasswordRequest,
  SessionSummary,
} from '@recruit/contracts';
import { Http, type HttpOptions } from './http';

const NO_REFRESH = { refreshOnUnauthorized: false } as const;

/** Typed calls to the auth and settings endpoints. Request/response types come from contracts. */
export function createApiClient(options: HttpOptions) {
  const http = new Http(options);

  return {
    http,
    auth: {
      login: (body: LoginRequest) =>
        http.request<AuthResult>('POST', '/auth/login', body, NO_REFRESH),
      verifyMfa: (body: MfaVerifyRequest) =>
        http.request<AuthResult>('POST', '/auth/mfa/verify', body, NO_REFRESH),
      startMfaSetup: (body: MfaSetupRequest) =>
        http.request<MfaSetupResponse>('POST', '/auth/mfa/setup', body, NO_REFRESH),
      confirmMfaSetup: (body: MfaConfirmRequest) =>
        http.request<AuthResult>('POST', '/auth/mfa/confirm', body, NO_REFRESH),
      logout: () => http.request<void>('POST', '/auth/logout', undefined, NO_REFRESH),
      me: () => http.request<MeResponse>('GET', '/auth/me'),
      sessions: () => http.request<SessionSummary[]>('GET', '/auth/sessions'),
      revokeSession: (id: string) => http.request<void>('DELETE', `/auth/sessions/${id}`),
      revokeAllSessions: () => http.request<void>('POST', '/auth/sessions/revoke-all'),
      acceptInvite: (body: AcceptInviteRequest) =>
        http.request<AuthResult>('POST', '/auth/invites/accept', body, NO_REFRESH),
      forgotPassword: (body: ForgotPasswordRequest) =>
        http.request<void>('POST', '/auth/password/forgot', body, NO_REFRESH),
      resetPassword: (body: ResetPasswordRequest) =>
        http.request<void>('POST', '/auth/password/reset', body, NO_REFRESH),
    },
    candidate: {
      loginMethods: () =>
        http.request<LoginMethodsResponse>('GET', '/public/auth/methods', undefined, NO_REFRESH),
      sendCode: (body: OtpSendRequest) =>
        http.request<OtpSendResponse>('POST', '/public/auth/otp/send', body, NO_REFRESH),
      verifyCode: (body: OtpVerifyRequest) =>
        http.request<AuthResult>('POST', '/public/auth/otp/verify', body, NO_REFRESH),
    },
    admin: {
      candidateLogin: () =>
        http.request<CandidateLoginSettings>('GET', '/admin/settings/candidate-login'),
      updateCandidateLogin: (body: CandidateLoginSettings) =>
        http.request<CandidateLoginSettings>('PUT', '/admin/settings/candidate-login', body),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
