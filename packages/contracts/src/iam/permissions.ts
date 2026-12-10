/**
 * Permission catalogue (docs/lld-api.md §11.4): `module.resource.action`.
 * The seed writes these to the `permissions` table; code references them by constant so a typo
 * is a compile error, not a silent 403.
 */
export const PERMISSIONS = {
  // Jobs
  'jobs.job.create': 'Create job requisitions',
  'jobs.job.read': 'View jobs',
  'jobs.job.update': 'Edit jobs',
  'jobs.job.approve': 'Approve and publish jobs',
  'jobs.assignment.manage': 'Assign recruiters and screeners to jobs',
  // Candidates
  'candidates.self.manage': 'Candidate self-service: own profile, applications, consents',
  'candidates.candidate.search': 'Search the full candidate database',
  'candidates.candidate.read': 'View candidate profiles',
  'candidates.candidate.manage': 'Add and edit candidate profiles and resumes',
  'candidates.candidate.import': 'Bulk-import candidates',
  'candidates.candidate.export': 'Export candidate lists to a spreadsheet',
  'candidates.contact.reveal': 'See candidate phone and email',
  // Screening
  'screening.ai.run': 'Run AI screening',
  'screening.ai.read': 'View AI screening results',
  'screening.rubric.manage': 'Edit and lock AI rubrics',
  'screening.qc.decide': 'Pass or send back in QC',
  // Applications
  'applications.application.create': 'Tag candidates to jobs',
  'applications.application.read': 'View applications and pipelines',
  'applications.application.move': 'Move applications between stages',
  'applications.application.skip_stage': 'Skip pipeline stages and reopen closed applications',
  // Submissions
  'submissions.submission.create': 'Submit candidates to clients',
  'submissions.submission.read': 'View submitted profiles',
  'submissions.submission.decide': 'Shortlist, reject or hold submitted profiles',
  // Interviews and offers
  'interviews.interview.manage': 'Schedule and update interviews',
  'interviews.feedback.create': 'Give interview feedback',
  'offers.offer.read': 'View offers and joinings',
  'offers.offer.manage': 'Create and update offers and joinings',
  // Communications
  'communications.template.manage': 'Create and edit message templates',
  'communications.message.send': 'Send email, WhatsApp and SMS messages to candidates',
  // Commercial
  'billing.contract.read': 'View client contracts',
  'billing.contract.manage': 'Manage client contracts',
  'billing.invoice.read': 'View invoices and payments',
  'billing.invoice.manage': 'Raise invoices and record payments',
  'leads.lead.read': 'View BD leads',
  'leads.lead.manage': 'Manage BD leads',
  // Administration
  'iam.user.read': 'View users',
  'iam.user.manage': 'Invite, update and deactivate users; reset 2FA',
  'iam.role.read': 'View roles and permissions',
  'iam.role.manage': 'Create and edit custom roles',
  'organizations.org.read': 'View organizations',
  'organizations.org.manage': 'Create and edit organizations',
  'organizations.team.read': 'View recruiter teams',
  'organizations.team.manage': 'Create and edit recruiter teams',
  'masters.master.manage': 'Edit master data',
  'cms.content.manage': 'Edit the job board home page, banners and site pages',
  'settings.setting.manage': 'Change platform settings',
  'audit.log.read': 'View audit logs',
  'reports.report.read': 'View reports',
  'reports.executive.read': 'View the executive dashboard (revenue, forecast, AI cost)',
} as const;

export type PermissionCode = keyof typeof PERMISSIONS;

export const PERMISSION_CODES = Object.keys(PERMISSIONS) as PermissionCode[];

export function permissionModule(code: PermissionCode): string {
  return code.split('.')[0] as string;
}

/** Widening order: a higher scope includes everything a lower one does. */
export const SCOPES = ['own', 'team', 'org', 'all'] as const;
export type Scope = (typeof SCOPES)[number];

export function scopeRank(scope: Scope): number {
  return SCOPES.indexOf(scope);
}

/** The wider of two scopes, used when a user holds the same permission through several roles. */
export function widestScope(a: Scope, b: Scope): Scope {
  return scopeRank(a) >= scopeRank(b) ? a : b;
}

/** What the API returns for the signed-in user: permission code → widest scope held. */
export type PermissionMap = Partial<Record<PermissionCode, Scope>>;
