import type {
  InterpretedSearch,
  InternalPreScreen,
  PreScreenAnswerRequest,
  PublicPreScreen,
  CalendarFeedCreated,
  CalendarFeedStatus,
  ExecutiveDashboard,
  ConvertLeadInput,
  CreateLeadInput,
  LeadBoard,
  LeadDetail,
  LeadListParams,
  LeadNoteRequest,
  PublicLeadInput,
  UpdateLeadInput,
  BillingProfile,
  BillingProfileInput,
  CreditNoteInput,
  DraftInvoiceInput,
  InvoiceDetail,
  InvoiceListParams,
  InvoicePage,
  RecordPaymentInput,
  RevenueSummary,
  ContractInput,
  ContractItem,
  StageNames,
  EraseAccountRequest,
  MyDataExport,
  AiSettings,
  AiUsage,
  FeatureFlags,
  RoleInput,
  CreateResumeInput,
  ResumeDoc,
  ResumeDocSummary,
  UpdateResumeInput,
  JobAlert,
  JobAlertInput,
  PublicJobListItem,
  JdDraft,
  JdDraftInput,
  JobMatch,
  ClientDashboard,
  FunnelReport,
  InternalDashboard,
  JobAgeingReport,
  OfferReport,
  ProductivityReport,
  ReportRange,
  SlaReport,
  CommentThread,
  CreateTaskInput,
  ListCommentsQuery,
  ListTasksQuery,
  PostCommentInput,
  TaskItem,
  Conversation,
  ConversationSummary,
  ListTemplatesQuery,
  MessageItem,
  MessageTemplate,
  MessageTemplateInput,
  NotificationPreferences,
  SendMessagesRequest,
  SendMessagesResult,
  FollowUpQuery,
  FollowUpQueueItem,
  MakeOfferInput,
  RecordExitRequest,
  RecordFollowUpInput,
  RecordJoiningInput,
  UpdateOfferInput,
  CancelInterviewRequest,
  ClientInterviewDetail,
  ClientInterviewListItem,
  ClientInterviewsQuery,
  InterviewFeedbackInput,
  InterviewOutcomeRequest,
  PersonRef,
  PickInterviewSlotRequest,
  RequestRescheduleRequest,
  RescheduleInterviewRequest,
  ScheduleInterviewInput,
  AcceptInviteRequest,
  MarkNotificationsReadRequest,
  NotificationList,
  ClientDecisionInput,
  ClientSubmissionDetail,
  ClientSubmissionItem,
  ConsentResponse,
  SubmitApplicationRequest,
  LogCallInput,
  QcDecisionInput,
  QcQueueItem,
  ApplicationScreening,
  OverrideScoreRequest,
  ScreeningState,
  ScreenJobRequest,
  ScreenJobResult,
  JobRubric,
  JobRubricState,
  UpdateRubricInput,
  ApplicationCard,
  ApplicationDetail,
  ApplyInput,
  BulkMoveInput,
  BulkMoveResult,
  ListApplicationsQuery,
  MoveApplicationInput,
  MyApplication,
  PipelineSummary,
  PublicJobDetail,
  TagCandidatesRequest,
  TagCandidatesResult,
  WithdrawApplicationRequest,
  AuditLogItem,
  AuthResult,
  AssigneeOption,
  AssignmentRole,
  CandidateDocumentItem,
  CandidateListItem,
  CandidateLoginSettings,
  CandidateProfile,
  CandidateSearchResult,
  CreateCandidateInput,
  ApiKeyCreated,
  InternalVoiceInterview,
  PublicVoiceInterview,
  SendVoiceInterviewRequest,
  BusyPerson,
  CalendarConnectionItem,
  CalendarSyncProvider,
  ResumeHelpInput,
  ResumeHelpItem,
  CandidateOfferResponseInput,
  JoiningDocType,
  JoiningDocumentItem,
  CmsHome,
  CmsHomeInput,
  CmsPageDetail,
  CmsPageInput,
  CmsPageItem,
  ApiKeyItem,
  CreateApiKeyInput,
  ExportInvoicesRequest,
  WebhookDeliveryItem,
  WebhookEndpointInput,
  WebhookEndpointItem,
  WebhookSecret,
  ExportJobItem,
  FileDownload,
  ImportJobItem,
  ImportRowItem,
  InternalCandidateDetail,
  ListImportRowsQuery,
  ResumeSuggestion,
  RevealedContact,
  ReviewResumeRequest,
  SearchCandidatesInput,
  UpdateCandidateInput,
  UpdateCandidateProfileInput,
  JobClientOption,
  ClientJobDetail,
  ClientJobListItem,
  CloseJobRequest,
  CreateClientJobInput,
  CreateInternalJobInput,
  InternalJobDetail,
  InternalJobListItem,
  JobTransitionRequest,
  JobWorkloadItem,
  RequestJobChangesRequest,
  SetJobAssignmentsRequest,
  UpdateClientJobInput,
  UpdateInternalJobInput,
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

/** One file in the `file` field of a multipart body. */
/** AI job-description drafts, under the portal's prefix. */
function jdDraftsApi(http: Http, base: string) {
  return {
    request: (body: JdDraftInput) => http.request<JdDraft>('POST', base, body),
    get: (id: string) => http.request<JdDraft>('GET', `${base}/${id}`),
  };
}

/** Comments: our team and clients use the same calls under their own prefix. */
function commentsApi(http: Http, base: string) {
  return {
    thread: (query: ListCommentsQuery) =>
      http.request<CommentThread>('GET', base, undefined, { query }),
    post: (body: PostCommentInput) => http.request<CommentThread>('POST', base, body),
    remove: (id: string) => http.request<void>('DELETE', `${base}/${id}`),
  };
}

/** A conversation post: its text, and a file when one is attached. */
function postForm(body: string, file: File | null): FormData | { body: string } {
  if (!file) return { body };
  const form = new FormData();
  form.append('body', body);
  form.append('file', file);
  return form;
}

function formWith(file: File): FormData {
  const form = new FormData();
  form.append('file', file);
  return form;
}

/** Job list filters as sent on the wire: `status` is comma-separated, e.g. "live,on_hold". */
export interface JobsListParams {
  q?: string;
  status?: string;
  clientOrgId?: string;
  assigned?: 'me';
  priority?: string;
  cursor?: string;
  limit?: number;
}

/** Calls shared by the client portal (/client/jobs) and the workspace (/internal/jobs). */
function jobsApi<Item, Detail, Create, Update>(http: Http, base: string) {
  const action = (name: string) => (id: string, body: JobTransitionRequest) =>
    http.request<Detail>('POST', `${base}/${id}/${name}`, body);
  return {
    list: (query: JobsListParams = {}) =>
      http.request<Page<Item>>('GET', base, undefined, { query: { ...query } }),
    get: (id: string) => http.request<Detail>('GET', `${base}/${id}`),
    create: (body: Create) => http.request<Detail>('POST', base, body),
    update: (id: string, body: Update) => http.request<Detail>('PATCH', `${base}/${id}`, body),
    submit: action('submit'),
    pause: action('pause'),
    resume: action('resume'),
    close: (id: string, body: CloseJobRequest) =>
      http.request<Detail>('POST', `${base}/${id}/close`, body),
    clone: (id: string) => http.request<Detail>('POST', `${base}/${id}/clone`),
  };
}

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
      profile: {
        get: () => http.request<CandidateProfile>('GET', '/candidate/profile'),
        update: (body: UpdateCandidateProfileInput) =>
          http.request<CandidateProfile>('PATCH', '/candidate/profile', body),
        uploadResume: (file: File) =>
          http.request<CandidateDocumentItem>('POST', '/candidate/resumes', formWith(file)),
        suggestion: (documentId: string) =>
          http.request<ResumeSuggestion>('GET', `/candidate/resumes/${documentId}/suggestion`),
        review: (documentId: string, body: ReviewResumeRequest) =>
          http.request<CandidateDocumentItem>(
            'POST',
            `/candidate/resumes/${documentId}/review`,
            body,
          ),
        downloadResume: (documentId: string) =>
          http.request<FileDownload>('GET', `/candidate/resumes/${documentId}/download`),
      },
      /** FR-CAN-12: AI help with the resume, optionally against a job. */
      resumeHelp: {
        request: (body: ResumeHelpInput) =>
          http.request<ResumeHelpItem>('POST', '/candidate/resume-help', body),
        get: (id: string) => http.request<ResumeHelpItem>('GET', `/candidate/resume-help/${id}`),
        recent: () => http.request<ResumeHelpItem[]>('GET', '/candidate/resume-help'),
      },
      /** FR-CAN-15: answering an offer and joining documents. */
      offers: {
        respond: (offerId: string, body: CandidateOfferResponseInput) =>
          http.request<MyApplication>('POST', `/candidate/offers/${offerId}/respond`, body),
        documents: (offerId: string) =>
          http.request<JoiningDocumentItem[]>('GET', `/candidate/offers/${offerId}/documents`),
        upload: (offerId: string, docType: JoiningDocType, file: File) => {
          const form = formWith(file);
          form.append('docType', docType);
          return http.request<JoiningDocumentItem[]>(
            'POST',
            `/candidate/offers/${offerId}/documents`,
            form,
          );
        },
        remove: (offerId: string, documentId: string) =>
          http.request<JoiningDocumentItem[]>(
            'DELETE',
            `/candidate/offers/${offerId}/documents/${documentId}`,
          ),
        download: (offerId: string, documentId: string) =>
          http.request<FileDownload>(
            'GET',
            `/candidate/offers/${offerId}/documents/${documentId}/download`,
          ),
      },
      applications: {
        apply: (jobId: string, body: ApplyInput) =>
          http.request<MyApplication>('POST', `/candidate/jobs/${jobId}/apply`, body),
        list: () => http.request<MyApplication[]>('GET', '/candidate/applications'),
        respondConsent: (consentId: string, body: ConsentResponse) =>
          http.request<MyApplication>('POST', `/candidate/consents/${consentId}`, body),
        withdraw: (id: string, body: WithdrawApplicationRequest) =>
          http.request<MyApplication>('POST', `/candidate/applications/${id}/withdraw`, body),
      },
      conversations: {
        list: () => http.request<ConversationSummary[]>('GET', '/candidate/conversations'),
        thread: (applicationId: string) =>
          http.request<Conversation>(
            'GET',
            `/candidate/applications/${applicationId}/conversation`,
          ),
        post: (applicationId: string, body: string, file: File | null = null) =>
          http.request<Conversation>(
            'POST',
            `/candidate/applications/${applicationId}/conversation`,
            postForm(body, file),
          ),
        download: (messageId: string) =>
          http.request<FileDownload>('GET', `/candidate/conversation-files/${messageId}`),
      },
      privacy: {
        export: () => http.request<MyDataExport>('GET', '/candidate/my-data'),
        erase: (body: EraseAccountRequest) => http.request<void>('POST', '/candidate/erase', body),
      },
      builtResumes: {
        list: () => http.request<ResumeDocSummary[]>('GET', '/candidate/built-resumes'),
        create: (body: CreateResumeInput) =>
          http.request<ResumeDoc>('POST', '/candidate/built-resumes', body),
        get: (id: string) => http.request<ResumeDoc>('GET', `/candidate/built-resumes/${id}`),
        update: (id: string, body: UpdateResumeInput) =>
          http.request<ResumeDoc>('PUT', `/candidate/built-resumes/${id}`, body),
        remove: (id: string) => http.request<void>('DELETE', `/candidate/built-resumes/${id}`),
      },
      jobs: {
        saved: () => http.request<PublicJobListItem[]>('GET', '/candidate/saved-jobs'),
        savedIds: () => http.request<string[]>('GET', '/candidate/saved-jobs/ids'),
        save: (jobId: string) => http.request<void>('PUT', `/candidate/saved-jobs/${jobId}`),
        unsave: (jobId: string) => http.request<void>('DELETE', `/candidate/saved-jobs/${jobId}`),
        recommended: () => http.request<PublicJobListItem[]>('GET', '/candidate/recommended-jobs'),
        alerts: () => http.request<JobAlert[]>('GET', '/candidate/job-alerts'),
        createAlert: (body: JobAlertInput) =>
          http.request<JobAlert[]>('POST', '/candidate/job-alerts', body),
        deleteAlert: (id: string) =>
          http.request<JobAlert[]>('DELETE', `/candidate/job-alerts/${id}`),
      },
      interviews: {
        pickSlot: (id: string, body: PickInterviewSlotRequest) =>
          http.request<MyApplication>('POST', `/candidate/interviews/${id}/slot`, body),
        requestReschedule: (id: string, body: RequestRescheduleRequest) =>
          http.request<MyApplication>(
            'POST',
            `/candidate/interviews/${id}/reschedule-request`,
            body,
          ),
      },
    },
    notifications: {
      preferences: () =>
        http.request<NotificationPreferences>('GET', '/me/notification-preferences'),
      savePreferences: (body: NotificationPreferences) =>
        http.request<NotificationPreferences>('PUT', '/me/notification-preferences', body),
      list: () => http.request<NotificationList>('GET', '/me/notifications'),
      markRead: (body: MarkNotificationsReadRequest) =>
        http.request<NotificationList>('POST', '/me/notifications/read', body),
    },
    /** FR-PLT-08: the person's own Google or Microsoft calendar. */
    calendarConnections: {
      list: () => http.request<CalendarConnectionItem[]>('GET', '/me/calendar-connections'),
      start: (provider: CalendarSyncProvider, returnTo: string) =>
        http.request<{ authUrl: string }>('POST', `/me/calendar-connections/${provider}`, {
          returnTo,
        }),
      disconnect: (provider: CalendarSyncProvider) =>
        http.request<void>('DELETE', `/me/calendar-connections/${provider}`),
      busy: (q: { userIds: string[]; from: string; to: string }) =>
        http.request<BusyPerson[]>('GET', '/me/calendar-connections/busy', undefined, {
          query: { userIds: q.userIds.join(','), from: q.from, to: q.to },
        }),
    },
    /** FR-PLT-07: the signed-in person's spreadsheet exports. */
    exports: {
      list: () => http.request<{ items: ExportJobItem[] }>('GET', '/me/exports'),
      get: (id: string) => http.request<ExportJobItem>('GET', `/me/exports/${id}`),
      download: (id: string) => http.request<FileDownload>('GET', `/me/exports/${id}/download`),
    },
    calendarFeed: {
      status: () => http.request<CalendarFeedStatus>('GET', '/me/calendar-feed'),
      create: () => http.request<CalendarFeedCreated>('POST', '/me/calendar-feed'),
      revoke: () => http.request<void>('DELETE', '/me/calendar-feed'),
      /** The link calendar apps subscribe to. */
      url: (token: string) => new URL(`/public/calendar/${token}.ics`, options.baseUrl).toString(),
    },
    public: {
      prescreen: {
        view: (token: string) =>
          http.request<PublicPreScreen>('GET', `/public/prescreen/${token}`, undefined, NO_REFRESH),
        answer: (token: string, body: PreScreenAnswerRequest) =>
          http.request<PublicPreScreen>(
            'POST',
            `/public/prescreen/${token}/answers`,
            body,
            NO_REFRESH,
          ),
      },
      voice: {
        view: (token: string) =>
          http.request<PublicVoiceInterview>(
            'GET',
            `/public/voice/${token}`,
            undefined,
            NO_REFRESH,
          ),
        answer: (token: string, no: number, file: Blob, durationSec: number) => {
          const form = new FormData();
          form.append('durationSec', String(Math.max(1, Math.round(durationSec))));
          form.append('file', file, 'answer');
          return http.request<PublicVoiceInterview>(
            'POST',
            `/public/voice/${token}/answers/${no}`,
            form,
            NO_REFRESH,
          );
        },
        complete: (token: string) =>
          http.request<PublicVoiceInterview>(
            'POST',
            `/public/voice/${token}/complete`,
            undefined,
            NO_REFRESH,
          ),
      },
      submitLead: (body: PublicLeadInput) =>
        http.request<{ ok: true }>('POST', '/public/leads', body, NO_REFRESH),
      features: () => http.request<FeatureFlags>('GET', '/public/features', undefined, NO_REFRESH),
      job: (slug: string) =>
        http.request<PublicJobDetail>('GET', `/public/jobs/${slug}`, undefined, NO_REFRESH),
    },
    client: {
      submissions: {
        list: (jobId: string) =>
          http.request<ClientSubmissionItem[]>('GET', `/client/jobs/${jobId}/submissions`),
        get: (id: string) =>
          http.request<ClientSubmissionDetail>('GET', `/client/submissions/${id}`),
        decide: (id: string, body: ClientDecisionInput) =>
          http.request<ClientSubmissionDetail>('POST', `/client/submissions/${id}/decision`, body),
        scheduleInterview: (id: string, body: ScheduleInterviewInput) =>
          http.request<ClientSubmissionDetail>(
            'POST',
            `/client/submissions/${id}/interviews`,
            body,
          ),
        makeOffer: (id: string, body: MakeOfferInput) =>
          http.request<ClientSubmissionDetail>('POST', `/client/submissions/${id}/offer`, body),
        recordJoining: (id: string, body: RecordJoiningInput) =>
          http.request<ClientSubmissionDetail>('POST', `/client/submissions/${id}/joining`, body),
        updateOffer: (offerId: string, body: UpdateOfferInput) =>
          http.request<ClientSubmissionDetail>('POST', `/client/offers/${offerId}`, body),
      },
      comments: commentsApi(http, '/client/comments'),
      invoices: {
        list: (query: InvoiceListParams = {}) =>
          http.request<InvoicePage>('GET', '/client/invoices', undefined, { query }),
        get: (id: string) => http.request<InvoiceDetail>('GET', `/client/invoices/${id}`),
      },
      jdDrafts: jdDraftsApi(http, '/client/jd-drafts'),
      dashboard: () => http.request<ClientDashboard>('GET', '/client/dashboard'),
      interviews: {
        list: (query: Partial<ClientInterviewsQuery> = {}) =>
          http.request<ClientInterviewListItem[]>('GET', '/client/interviews', undefined, {
            query,
          }),
        get: (id: string) => http.request<ClientInterviewDetail>('GET', `/client/interviews/${id}`),
        feedback: (id: string, body: InterviewFeedbackInput) =>
          http.request<ClientInterviewDetail>('POST', `/client/interviews/${id}/feedback`, body),
        interviewers: () => http.request<PersonRef[]>('GET', '/client/interviewers'),
        reschedule: (id: string, body: RescheduleInterviewRequest) =>
          http.request<ClientSubmissionDetail>('POST', `/client/interviews/${id}/reschedule`, body),
        cancel: (id: string, body: CancelInterviewRequest) =>
          http.request<ClientSubmissionDetail>('POST', `/client/interviews/${id}/cancel`, body),
        outcome: (id: string, body: InterviewOutcomeRequest) =>
          http.request<ClientSubmissionDetail>('POST', `/client/interviews/${id}/outcome`, body),
        pickSlot: (id: string, body: PickInterviewSlotRequest) =>
          http.request<ClientSubmissionDetail>('POST', `/client/interviews/${id}/slot`, body),
      },
      users: usersApi(http, '/client/users'),
      jobs: jobsApi<ClientJobListItem, ClientJobDetail, CreateClientJobInput, UpdateClientJobInput>(
        http,
        '/client/jobs',
      ),
    },
    internal: {
      voice: {
        get: (applicationId: string) =>
          http
            .request<{
              voiceInterview: InternalVoiceInterview | null;
            }>('GET', `/internal/applications/${applicationId}/voice-interview`)
            .then((r) => r.voiceInterview),
        send: (applicationId: string, body: SendVoiceInterviewRequest) =>
          http
            .request<{
              voiceInterview: InternalVoiceInterview | null;
            }>('POST', `/internal/applications/${applicationId}/voice-interview`, body)
            .then((r) => r.voiceInterview),
        listen: (applicationId: string, answerId: string) =>
          http.request<FileDownload>(
            'GET',
            `/internal/applications/${applicationId}/voice-interview/answers/${answerId}/audio`,
          ),
      },
      prescreen: {
        get: (applicationId: string) =>
          http
            .request<{
              preScreen: InternalPreScreen | null;
            }>('GET', `/internal/applications/${applicationId}/prescreen`)
            .then((r) => r.preScreen),
        send: (applicationId: string) =>
          http.request<InternalPreScreen>(
            'POST',
            `/internal/applications/${applicationId}/prescreen`,
          ),
      },
      leads: {
        board: (query: LeadListParams = {}) =>
          http.request<LeadBoard>('GET', '/internal/leads', undefined, { query }),
        owners: () => http.request<PersonRef[]>('GET', '/internal/leads/owners'),
        get: (id: string) => http.request<LeadDetail>('GET', `/internal/leads/${id}`),
        create: (body: CreateLeadInput) =>
          http.request<LeadDetail>('POST', '/internal/leads', body),
        update: (id: string, body: UpdateLeadInput) =>
          http.request<LeadDetail>('PATCH', `/internal/leads/${id}`, body),
        note: (id: string, body: LeadNoteRequest) =>
          http.request<LeadDetail>('POST', `/internal/leads/${id}/notes`, body),
        convert: (id: string, body: ConvertLeadInput) =>
          http.request<LeadDetail>('POST', `/internal/leads/${id}/convert`, body),
      },
      jobs: {
        ...jobsApi<
          InternalJobListItem,
          InternalJobDetail,
          CreateInternalJobInput,
          UpdateInternalJobInput
        >(http, '/internal/jobs'),
        approve: (id: string, body: JobTransitionRequest) =>
          http.request<InternalJobDetail>('POST', `/internal/jobs/${id}/approve`, body),
        publish: (id: string, body: JobTransitionRequest) =>
          http.request<InternalJobDetail>('POST', `/internal/jobs/${id}/publish`, body),
        requestChanges: (id: string, body: RequestJobChangesRequest) =>
          http.request<InternalJobDetail>('POST', `/internal/jobs/${id}/request-changes`, body),
        assign: (id: string, body: SetJobAssignmentsRequest) =>
          http.request<InternalJobDetail>('PUT', `/internal/jobs/${id}/assignments`, body),
        workload: () => http.request<JobWorkloadItem[]>('GET', '/internal/jobs/workload'),
        clients: (query: { q?: string; limit?: number } = {}) =>
          http.request<JobClientOption[]>('GET', '/internal/jobs/clients', undefined, { query }),
        assignees: (query: { role: AssignmentRole; q?: string; limit?: number }) =>
          http.request<AssigneeOption[]>('GET', '/internal/jobs/assignees', undefined, { query }),
      },
      candidates: {
        search: (body: SearchCandidatesInput) =>
          http.request<CandidateSearchResult>('POST', '/internal/candidates/search', body),
        export: (body: SearchCandidatesInput) =>
          http.request<ExportJobItem>('POST', '/internal/candidates/export', body),
        interpret: (text: string) =>
          http.request<InterpretedSearch>('POST', '/internal/candidates/search/interpret', {
            text,
          }),
        list: (query: { q?: string; cursor?: string; limit?: number } = {}) =>
          http.request<Page<CandidateListItem>>('GET', '/internal/candidates', undefined, {
            query,
          }),
        get: (id: string) =>
          http.request<InternalCandidateDetail>('GET', `/internal/candidates/${id}`),
        create: (body: CreateCandidateInput) =>
          http.request<InternalCandidateDetail>('POST', '/internal/candidates', body),
        update: (id: string, body: UpdateCandidateInput) =>
          http.request<InternalCandidateDetail>('PATCH', `/internal/candidates/${id}`, body),
        revealContact: (id: string) =>
          http.request<RevealedContact>('POST', `/internal/candidates/${id}/reveal-contact`),
        uploadResume: (id: string, file: File) =>
          http.request<CandidateDocumentItem>(
            'POST',
            `/internal/candidates/${id}/resumes`,
            formWith(file),
          ),
        downloadResume: (id: string, documentId: string) =>
          http.request<FileDownload>(
            'GET',
            `/internal/candidates/${id}/resumes/${documentId}/download`,
          ),
      },
      applications: {
        pipeline: (jobId: string) =>
          http.request<PipelineSummary>('GET', `/internal/jobs/${jobId}/pipeline`),
        exportPipeline: (jobId: string) =>
          http.request<ExportJobItem>('POST', `/internal/jobs/${jobId}/pipeline/export`),
        list: (jobId: string, query: Partial<ListApplicationsQuery> = {}) =>
          http.request<Page<ApplicationCard>>(
            'GET',
            `/internal/jobs/${jobId}/applications`,
            undefined,
            {
              query,
            },
          ),
        matches: (jobId: string, limit = 20) =>
          http.request<JobMatch[]>('GET', `/internal/jobs/${jobId}/matches`, undefined, {
            query: { limit },
          }),
        tag: (jobId: string, body: TagCandidatesRequest) =>
          http.request<TagCandidatesResult>('POST', `/internal/jobs/${jobId}/applications`, body),
        moveMany: (jobId: string, body: BulkMoveInput) =>
          http.request<BulkMoveResult>('POST', `/internal/jobs/${jobId}/applications/move`, body),
        get: (id: string) => http.request<ApplicationDetail>('GET', `/internal/applications/${id}`),
        logCall: (id: string, body: LogCallInput) =>
          http.request<ApplicationDetail>('POST', `/internal/applications/${id}/calls`, body),
        requestQc: (id: string, note: string | null = null) =>
          http.request<ApplicationDetail>('POST', `/internal/applications/${id}/qc`, { note }),
        decideQc: (id: string, body: QcDecisionInput) =>
          http.request<ApplicationDetail>('POST', `/internal/applications/${id}/qc/decision`, body),
        qcQueue: () => http.request<QcQueueItem[]>('GET', '/internal/qc-queue'),
        requestConsent: (id: string) =>
          http.request<ApplicationDetail>('POST', `/internal/applications/${id}/consent`),
        submit: (id: string, body: SubmitApplicationRequest) =>
          http.request<ApplicationDetail>('POST', `/internal/applications/${id}/submit`, body),
        move: (id: string, body: MoveApplicationInput) =>
          http.request<ApplicationDetail>('POST', `/internal/applications/${id}/move`, body),
      },
      dashboard: () => http.request<InternalDashboard>('GET', '/internal/dashboard'),
      reports: {
        executive: () => http.request<ExecutiveDashboard>('GET', '/internal/reports/executive'),
        funnel: (query: Partial<ReportRange> = {}) =>
          http.request<FunnelReport>('GET', '/internal/reports/funnel', undefined, { query }),
        productivity: (query: Partial<ReportRange> = {}) =>
          http.request<ProductivityReport>('GET', '/internal/reports/productivity', undefined, {
            query,
          }),
        sla: (query: Partial<ReportRange> = {}) =>
          http.request<SlaReport>('GET', '/internal/reports/sla', undefined, { query }),
        offers: (query: Partial<ReportRange> = {}) =>
          http.request<OfferReport>('GET', '/internal/reports/offers', undefined, { query }),
        jobAgeing: (query: Partial<ReportRange> = {}) =>
          http.request<JobAgeingReport>('GET', '/internal/reports/job-ageing', undefined, {
            query,
          }),
      },
      tasks: {
        list: (query: Partial<ListTasksQuery> = {}) =>
          http.request<TaskItem[]>('GET', '/internal/tasks', undefined, { query }),
        assignees: () => http.request<PersonRef[]>('GET', '/internal/tasks/assignees'),
        create: (body: CreateTaskInput) => http.request<TaskItem>('POST', '/internal/tasks', body),
        complete: (id: string) => http.request<TaskItem>('POST', `/internal/tasks/${id}/complete`),
        reopen: (id: string) => http.request<TaskItem>('POST', `/internal/tasks/${id}/reopen`),
        cancel: (id: string) => http.request<TaskItem>('POST', `/internal/tasks/${id}/cancel`),
      },
      comments: commentsApi(http, '/internal/comments'),
      jdDrafts: jdDraftsApi(http, '/internal/jd-drafts'),
      conversations: {
        thread: (applicationId: string) =>
          http.request<Conversation>('GET', `/internal/applications/${applicationId}/conversation`),
        post: (applicationId: string, body: string, file: File | null = null) =>
          http.request<Conversation>(
            'POST',
            `/internal/applications/${applicationId}/conversation`,
            postForm(body, file),
          ),
        download: (messageId: string) =>
          http.request<FileDownload>('GET', `/internal/conversation-files/${messageId}`),
      },
      communications: {
        templates: (
          query: Partial<{
            channel: ListTemplatesQuery['channel'];
            includeArchived: 'true' | 'false';
          }> = {},
        ) =>
          http.request<MessageTemplate[]>('GET', '/internal/message-templates', undefined, {
            query,
          }),
        createTemplate: (body: MessageTemplateInput) =>
          http.request<MessageTemplate>('POST', '/internal/message-templates', body),
        updateTemplate: (id: string, body: MessageTemplateInput) =>
          http.request<MessageTemplate>('PUT', `/internal/message-templates/${id}`, body),
        archiveTemplate: (id: string) =>
          http.request<MessageTemplate>('POST', `/internal/message-templates/${id}/archive`),
        restoreTemplate: (id: string) =>
          http.request<MessageTemplate>('POST', `/internal/message-templates/${id}/restore`),
        send: (jobId: string, body: SendMessagesRequest) =>
          http.request<SendMessagesResult>('POST', `/internal/jobs/${jobId}/messages`, body),
        log: (applicationId: string) =>
          http.request<MessageItem[]>('GET', `/internal/applications/${applicationId}/messages`),
      },
      offers: {
        joiningDocuments: (offerId: string) =>
          http.request<JoiningDocumentItem[]>('GET', `/internal/offers/${offerId}/documents`),
        downloadJoiningDocument: (offerId: string, documentId: string) =>
          http.request<FileDownload>(
            'GET',
            `/internal/offers/${offerId}/documents/${documentId}/download`,
          ),
        make: (applicationId: string, body: MakeOfferInput) =>
          http.request<ApplicationDetail>(
            'POST',
            `/internal/applications/${applicationId}/offer`,
            body,
          ),
        update: (offerId: string, body: UpdateOfferInput) =>
          http.request<ApplicationDetail>('POST', `/internal/offers/${offerId}`, body),
        recordJoining: (applicationId: string, body: RecordJoiningInput) =>
          http.request<ApplicationDetail>(
            'POST',
            `/internal/applications/${applicationId}/joining`,
            body,
          ),
        exit: (joiningId: string, body: RecordExitRequest) =>
          http.request<ApplicationDetail>('POST', `/internal/joinings/${joiningId}/exit`, body),
        followUp: (followUpId: string, body: RecordFollowUpInput) =>
          http.request<ApplicationDetail>('POST', `/internal/follow-ups/${followUpId}`, body),
        due: (query: Partial<FollowUpQuery> = {}) =>
          http.request<FollowUpQueueItem[]>('GET', '/internal/follow-ups', undefined, { query }),
      },
      interviews: {
        interviewers: (applicationId: string) =>
          http.request<PersonRef[]>('GET', `/internal/applications/${applicationId}/interviewers`),
        schedule: (applicationId: string, body: ScheduleInterviewInput) =>
          http.request<ApplicationDetail>(
            'POST',
            `/internal/applications/${applicationId}/interviews`,
            body,
          ),
        reschedule: (id: string, body: RescheduleInterviewRequest) =>
          http.request<ApplicationDetail>('POST', `/internal/interviews/${id}/reschedule`, body),
        cancel: (id: string, body: CancelInterviewRequest) =>
          http.request<ApplicationDetail>('POST', `/internal/interviews/${id}/cancel`, body),
        outcome: (id: string, body: InterviewOutcomeRequest) =>
          http.request<ApplicationDetail>('POST', `/internal/interviews/${id}/outcome`, body),
        pickSlot: (id: string, body: PickInterviewSlotRequest) =>
          http.request<ApplicationDetail>('POST', `/internal/interviews/${id}/slot`, body),
      },
      screening: {
        get: (applicationId: string) =>
          http.request<ScreeningState>('GET', `/internal/applications/${applicationId}/screening`),
        rerun: (applicationId: string) =>
          http.request<ScreeningState>(
            'POST',
            `/internal/applications/${applicationId}/screening/rerun`,
          ),
        override: (applicationId: string, body: OverrideScoreRequest) =>
          http.request<ApplicationScreening>(
            'POST',
            `/internal/applications/${applicationId}/screening/override`,
            body,
          ),
        screenJob: (jobId: string, body: Partial<ScreenJobRequest> = {}) =>
          http.request<ScreenJobResult>('POST', `/internal/jobs/${jobId}/screen`, body),
      },
      rubric: {
        get: (jobId: string) =>
          http.request<JobRubricState>('GET', `/internal/jobs/${jobId}/rubric`),
        update: (jobId: string, body: UpdateRubricInput) =>
          http.request<JobRubric>('PUT', `/internal/jobs/${jobId}/rubric`, body),
        lock: (jobId: string, version: number) =>
          http.request<JobRubric>('POST', `/internal/jobs/${jobId}/rubric/lock`, { version }),
        unlock: (jobId: string, version: number) =>
          http.request<JobRubric>('POST', `/internal/jobs/${jobId}/rubric/unlock`, { version }),
        regenerate: (jobId: string, version: number) =>
          http.request<JobRubric>('POST', `/internal/jobs/${jobId}/rubric/regenerate`, { version }),
      },
      imports: {
        start: (file: File) =>
          http.request<ImportJobItem>('POST', '/internal/candidate-imports', formWith(file)),
        list: (query: { cursor?: string; limit?: number } = {}) =>
          http.request<Page<ImportJobItem>>('GET', '/internal/candidate-imports', undefined, {
            query,
          }),
        get: (id: string) =>
          http.request<ImportJobItem>('GET', `/internal/candidate-imports/${id}`),
        rows: (id: string, query: Partial<ListImportRowsQuery> = {}) =>
          http.request<Page<ImportRowItem>>(
            'GET',
            `/internal/candidate-imports/${id}/rows`,
            undefined,
            { query },
          ),
        template: () => http.download('/internal/candidate-imports/template'),
      },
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
      /** FR-ADM-11: job-board content. */
      cms: {
        home: () => http.request<CmsHome>('GET', '/admin/cms/home'),
        updateHome: (body: CmsHomeInput) => http.request<CmsHome>('PUT', '/admin/cms/home', body),
        pages: () => http.request<CmsPageItem[]>('GET', '/admin/cms/pages'),
        page: (id: string) => http.request<CmsPageDetail>('GET', `/admin/cms/pages/${id}`),
        createPage: (body: CmsPageInput) =>
          http.request<CmsPageDetail>('POST', '/admin/cms/pages', body),
        updatePage: (id: string, body: CmsPageInput & { version: number }) =>
          http.request<CmsPageDetail>('PUT', `/admin/cms/pages/${id}`, body),
        deletePage: (id: string) => http.request<void>('DELETE', `/admin/cms/pages/${id}`),
      },
      /** FR-PLT-09: partner API keys. */
      apiKeys: {
        list: () => http.request<ApiKeyItem[]>('GET', '/admin/api-keys'),
        create: (body: CreateApiKeyInput) =>
          http.request<ApiKeyCreated>('POST', '/admin/api-keys', body),
        revoke: (id: string) => http.request<ApiKeyItem>('POST', `/admin/api-keys/${id}/revoke`),
      },
      /** FR-BD-03, FR-PLT-09: outgoing webhooks. */
      webhooks: {
        list: () => http.request<WebhookEndpointItem[]>('GET', '/admin/webhooks'),
        create: (body: WebhookEndpointInput) =>
          http.request<WebhookSecret>('POST', '/admin/webhooks', body),
        update: (id: string, body: WebhookEndpointInput & { version: number }) =>
          http.request<WebhookEndpointItem>('PUT', `/admin/webhooks/${id}`, body),
        remove: (id: string) => http.request<void>('DELETE', `/admin/webhooks/${id}`),
        rotate: (id: string) =>
          http.request<WebhookSecret>('POST', `/admin/webhooks/${id}/rotate-secret`),
        test: (id: string) => http.request<void>('POST', `/admin/webhooks/${id}/test`),
        deliveries: (id: string) =>
          http.request<WebhookDeliveryItem[]>('GET', `/admin/webhooks/${id}/deliveries`),
        retry: (deliveryId: string) =>
          http.request<WebhookDeliveryItem>(
            'POST',
            `/admin/webhook-deliveries/${deliveryId}/retry`,
          ),
      },
      invoices: {
        list: (query: InvoiceListParams = {}) =>
          http.request<InvoicePage>('GET', '/admin/invoices', undefined, { query }),
        revenue: () => http.request<RevenueSummary>('GET', '/admin/invoices/revenue'),
        paymentLink: (id: string) =>
          http.request<InvoiceDetail>('POST', `/admin/invoices/${id}/payment-link`),
        export: (body: Partial<ExportInvoicesRequest> = {}) =>
          http.request<ExportJobItem>('POST', '/admin/invoices/export', body),
        get: (id: string) => http.request<InvoiceDetail>('GET', `/admin/invoices/${id}`),
        create: (orgId: string, body: DraftInvoiceInput) =>
          http.request<InvoiceDetail>('POST', `/admin/orgs/${orgId}/invoices`, body),
        update: (id: string, body: DraftInvoiceInput & { version: number }) =>
          http.request<InvoiceDetail>('PUT', `/admin/invoices/${id}`, body),
        issue: (id: string, version: number) =>
          http.request<InvoiceDetail>('POST', `/admin/invoices/${id}/issue`, { version }),
        cancel: (id: string, version: number) =>
          http.request<InvoiceDetail>('POST', `/admin/invoices/${id}/cancel`, { version }),
        pay: (id: string, body: RecordPaymentInput) =>
          http.request<InvoiceDetail>('POST', `/admin/invoices/${id}/payments`, body),
        credit: (id: string, body: CreditNoteInput) =>
          http.request<InvoiceDetail>('POST', `/admin/invoices/${id}/credit-notes`, body),
      },
      billingProfile: {
        get: () => http.request<BillingProfile | null>('GET', '/admin/billing-profile'),
        update: (body: BillingProfileInput) =>
          http.request<BillingProfile>('PUT', '/admin/billing-profile', body),
      },
      contracts: {
        list: (orgId: string) =>
          http.request<ContractItem[]>('GET', `/admin/orgs/${orgId}/contracts`),
        create: (orgId: string, body: ContractInput) =>
          http.request<ContractItem>('POST', `/admin/orgs/${orgId}/contracts`, body),
        update: (id: string, body: ContractInput & { version: number }) =>
          http.request<ContractItem>('PUT', `/admin/contracts/${id}`, body),
        remove: (id: string) => http.request<void>('DELETE', `/admin/contracts/${id}`),
      },
      permissions: () =>
        http.request<{ code: string; description: string }[]>('GET', '/admin/permissions'),
      createRole: (body: RoleInput) => http.request<RoleListItem>('POST', '/admin/roles', body),
      updateRole: (id: string, body: RoleInput) =>
        http.request<RoleListItem>('PUT', `/admin/roles/${id}`, body),
      deleteRole: (id: string) => http.request<void>('DELETE', `/admin/roles/${id}`),
      aiSettings: () => http.request<AiSettings>('GET', '/admin/settings/ai'),
      updateAiSettings: (body: AiSettings) =>
        http.request<AiSettings>('PUT', '/admin/settings/ai', body),
      aiUsage: () => http.request<AiUsage>('GET', '/admin/settings/ai/usage'),
      features: () => http.request<FeatureFlags>('GET', '/admin/settings/features'),
      updateFeatures: (body: FeatureFlags) =>
        http.request<FeatureFlags>('PUT', '/admin/settings/features', body),
      orgs: {
        list: (query: Partial<ListOrgsQuery> = {}) =>
          http.request<Page<OrgListItem>>('GET', '/admin/orgs', undefined, {
            query: query,
          }),
        get: (id: string) => http.request<OrgDetail>('GET', `/admin/orgs/${id}`),
        create: (body: CreateOrgRequest) => http.request<OrgDetail>('POST', '/admin/orgs', body),
        update: (id: string, body: UpdateOrgRequest) =>
          http.request<OrgDetail>('PATCH', `/admin/orgs/${id}`, body),
        stageNames: (id: string) =>
          http.request<StageNames>('GET', `/admin/orgs/${id}/stage-names`),
        updateStageNames: (id: string, body: StageNames) =>
          http.request<StageNames>('PUT', `/admin/orgs/${id}/stage-names`, body),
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
