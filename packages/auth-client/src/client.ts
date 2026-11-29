import type {
  AcceptInviteRequest,
  AuditLogItem,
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
  CreateMasterInput,
  CreateOrgRequest,
  CreateTeamRequest,
  InviteClientUserRequest,
  InviteUserRequest,
  ListAuditLogsQuery,
  ListMastersQuery,
  ListOrgsQuery,
  ListUsersQuery,
  MasterItem,
  MasterLookupQuery,
  MasterOption,
  MasterType,
  OrgDetail,
  OrgListItem,
  Page,
  RoleListItem,
  TeamListItem,
  UpdateMasterInput,
  UpdateOrgRequest,
  UpdateTeamRequest,
  UpdateUserRequest,
  UserListItem,
} from '@recruit/contracts';
import { Http, type HttpOptions } from './http';

const NO_REFRESH = { refreshOnUnauthorized: false } as const;

/**
 * The same user-management calls work for three audiences, differing only by base path:
 * internal staff (/admin/users), one client's users (/admin/orgs/:id/users) and the client
 * admin's own team (/client/users).
 */
function usersApi(http: Http, base: string) {
  return {
    list: (query: Partial<ListUsersQuery> = {}) =>
      http.request<Page<UserListItem>>('GET', base, undefined, { query }),
    invite: (body: InviteUserRequest | InviteClientUserRequest) =>
      http.request<UserListItem>('POST', base, body),
    update: (id: string, body: UpdateUserRequest) =>
      http.request<UserListItem>('PATCH', `${base}/${id}`, body),
    resendInvite: (id: string) => http.request<void>('POST', `${base}/${id}/resend-invite`),
    resetMfa: (id: string) => http.request<void>('POST', `${base}/${id}/reset-mfa`),
  };
}

export type UsersApi = ReturnType<typeof usersApi>;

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
    client: {
      users: usersApi(http, '/client/users'),
    },
    /** Typeahead for pickers; any signed-in user. */
    masters: {
      lookup: (type: MasterType, query: Partial<MasterLookupQuery> = {}) =>
        http.request<MasterOption[]>('GET', `/masters/${type}`, undefined, { query }),
    },
    admin: {
      users: usersApi(http, '/admin/users'),
      orgUsers: (orgId: string) => usersApi(http, `/admin/orgs/${orgId}/users`),
      roles: () => http.request<RoleListItem[]>('GET', '/admin/roles'),
      orgs: {
        list: (query: Partial<ListOrgsQuery> = {}) =>
          http.request<Page<OrgListItem>>('GET', '/admin/orgs', undefined, {
            query: query,
          }),
        get: (id: string) => http.request<OrgDetail>('GET', `/admin/orgs/${id}`),
        create: (body: CreateOrgRequest) => http.request<OrgDetail>('POST', '/admin/orgs', body),
        update: (id: string, body: UpdateOrgRequest) =>
          http.request<OrgDetail>('PATCH', `/admin/orgs/${id}`, body),
      },
      teams: {
        list: () => http.request<TeamListItem[]>('GET', '/admin/teams'),
        create: (body: CreateTeamRequest) =>
          http.request<TeamListItem>('POST', '/admin/teams', body),
        update: (id: string, body: UpdateTeamRequest) =>
          http.request<TeamListItem>('PATCH', `/admin/teams/${id}`, body),
        remove: (id: string) => http.request<void>('DELETE', `/admin/teams/${id}`),
      },
      masters: {
        list: (type: MasterType, query: Partial<ListMastersQuery> = {}) =>
          http.request<Page<MasterItem>>('GET', `/admin/masters/${type}`, undefined, { query }),
        create: (type: MasterType, body: CreateMasterInput) =>
          http.request<MasterItem>('POST', `/admin/masters/${type}`, body),
        update: (type: MasterType, id: string, body: UpdateMasterInput) =>
          http.request<MasterItem>('PATCH', `/admin/masters/${type}/${id}`, body),
      },
      auditLogs: (query: Partial<ListAuditLogsQuery> = {}) =>
        http.request<Page<AuditLogItem>>('GET', '/admin/audit-logs', undefined, { query }),
      candidateLogin: () =>
        http.request<CandidateLoginSettings>('GET', '/admin/settings/candidate-login'),
      updateCandidateLogin: (body: CandidateLoginSettings) =>
        http.request<CandidateLoginSettings>('PUT', '/admin/settings/candidate-login', body),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
