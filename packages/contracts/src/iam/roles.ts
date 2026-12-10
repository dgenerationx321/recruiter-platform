import { PERMISSION_CODES, type PermissionCode, type Scope } from './permissions';

export const USER_TYPES = ['internal', 'client', 'candidate'] as const;
export type UserType = (typeof USER_TYPES)[number];

export interface SystemRoleDefinition {
  key: string;
  name: string;
  description: string;
  userType: UserType;
  grants: Partial<Record<PermissionCode, Scope>>;
}

const all = (codes: PermissionCode[], scope: Scope) =>
  Object.fromEntries(codes.map((code) => [code, scope])) as Partial<Record<PermissionCode, Scope>>;

const CANDIDATE_DB: PermissionCode[] = [
  'candidates.candidate.search',
  'candidates.candidate.read',
  'candidates.candidate.manage',
  'candidates.contact.reveal',
];

/**
 * Default roles seeded from the permission matrix in docs/prd.md §3.3. Scope meanings
 * (docs/lld-api.md §11.4): own = records I own or am assigned to, team = my team's,
 * org = my organization's, all = platform-wide. Conditional rules from the matrix (e.g. client
 * contact reveal only after the interview stage, screeners moving only QC stages) are enforced
 * in the owning module's domain logic, not here.
 */
export const SYSTEM_ROLES: SystemRoleDefinition[] = [
  {
    key: 'candidate',
    name: 'Candidate',
    description: 'Job seeker using the candidate portal',
    userType: 'candidate',
    grants: { 'candidates.self.manage': 'own', 'offers.offer.read': 'own' },
  },
  {
    key: 'client_admin',
    name: 'Client admin',
    description: 'Manages the client company: jobs, decisions, users',
    userType: 'client',
    grants: all(
      [
        'jobs.job.create',
        'jobs.job.read',
        'jobs.job.update',
        'submissions.submission.read',
        'submissions.submission.decide',
        'screening.ai.read',
        'candidates.contact.reveal',
        'interviews.interview.manage',
        'interviews.feedback.create',
        'offers.offer.read',
        'offers.offer.manage',
        'billing.contract.read',
        'billing.invoice.read',
        'iam.user.read',
        'iam.user.manage',
        'iam.role.read',
      ],
      'org',
    ),
  },
  {
    key: 'hiring_manager',
    name: 'Hiring manager',
    description: 'Client-side owner of requisitions; reviews profiles and gives feedback',
    userType: 'client',
    grants: all(
      [
        'jobs.job.create',
        'jobs.job.read',
        'submissions.submission.read',
        'submissions.submission.decide',
        'screening.ai.read',
        'candidates.contact.reveal',
        'interviews.interview.manage',
        'interviews.feedback.create',
        'offers.offer.read',
      ],
      'org',
    ),
  },
  {
    key: 'interviewer',
    name: 'Interviewer',
    description: 'Client-side interviewer for assigned rounds',
    userType: 'client',
    grants: { 'interviews.feedback.create': 'own', 'submissions.submission.read': 'own' },
  },
  {
    key: 'recruiter',
    name: 'Recruiter',
    description: 'Sources, screens and moves candidates on assigned jobs',
    userType: 'internal',
    grants: {
      'jobs.job.create': 'own',
      'jobs.job.read': 'own',
      ...all(CANDIDATE_DB, 'all'),
      'candidates.candidate.import': 'all',
      'screening.ai.run': 'own',
      'screening.ai.read': 'own',
      'applications.application.create': 'own',
      'applications.application.read': 'own',
      'applications.application.move': 'own',
      'interviews.interview.manage': 'own',
      'offers.offer.read': 'own',
      'offers.offer.manage': 'own',
      'communications.message.send': 'own',
    },
  },
  {
    key: 'screener',
    name: 'Screener',
    description: 'Quality gate before profiles reach the client',
    userType: 'internal',
    grants: {
      'jobs.job.read': 'own',
      ...all(CANDIDATE_DB, 'all'),
      'screening.ai.run': 'own',
      'screening.ai.read': 'own',
      'screening.qc.decide': 'own',
      'applications.application.read': 'own',
      'applications.application.move': 'own',
      'submissions.submission.create': 'own',
      'submissions.submission.read': 'own',
      'communications.message.send': 'own',
    },
  },
  {
    key: 'team_lead',
    name: 'Team lead',
    description: 'Allocates jobs and watches SLAs for a recruiter team',
    userType: 'internal',
    grants: {
      ...all(
        [
          'jobs.job.create',
          'jobs.job.read',
          'jobs.job.update',
          'jobs.job.approve',
          'jobs.assignment.manage',
          'screening.ai.run',
          'screening.ai.read',
          'screening.rubric.manage',
          'screening.qc.decide',
          'applications.application.create',
          'applications.application.read',
          'applications.application.move',
          'applications.application.skip_stage',
          'submissions.submission.create',
          'submissions.submission.read',
          'interviews.interview.manage',
          'offers.offer.read',
          'offers.offer.manage',
          'audit.log.read',
          'reports.report.read',
          'organizations.team.read',
          'communications.message.send',
          'communications.template.manage',
        ],
        'team',
      ),
      ...all(CANDIDATE_DB, 'all'),
      'candidates.candidate.import': 'all',
      'candidates.candidate.export': 'all',
    },
  },
  {
    key: 'account_manager',
    name: 'Account manager',
    description: 'Owns client relationships; approves client JDs',
    userType: 'internal',
    grants: {
      ...all(
        [
          'jobs.job.create',
          'jobs.job.read',
          'jobs.job.update',
          'jobs.job.approve',
          'jobs.assignment.manage',
          'screening.ai.run',
          'screening.ai.read',
          'applications.application.read',
          'applications.application.move',
          'submissions.submission.create',
          'submissions.submission.read',
          'interviews.interview.manage',
          'offers.offer.read',
          'offers.offer.manage',
          'billing.contract.read',
          'billing.invoice.read',
          'organizations.org.read',
          'reports.report.read',
          'communications.message.send',
        ],
        'own',
      ),
      ...all(CANDIDATE_DB, 'all'),
      'leads.lead.read': 'all',
    },
  },
  {
    key: 'bd',
    name: 'Business development',
    description: 'Works employer leads',
    userType: 'internal',
    grants: { 'leads.lead.read': 'all', 'leads.lead.manage': 'own' },
  },
  {
    key: 'finance',
    name: 'Finance',
    description: 'Contracts, invoices and payments',
    userType: 'internal',
    grants: all(
      [
        'offers.offer.read',
        'billing.contract.read',
        'billing.contract.manage',
        'billing.invoice.read',
        'billing.invoice.manage',
        'organizations.org.read',
        'reports.report.read',
      ],
      'all',
    ),
  },
  {
    key: 'super_admin',
    name: 'Super admin',
    description: 'Full platform access',
    userType: 'internal',
    grants: all(
      PERMISSION_CODES.filter((code) => code !== 'candidates.self.manage'),
      'all',
    ),
  },
];
