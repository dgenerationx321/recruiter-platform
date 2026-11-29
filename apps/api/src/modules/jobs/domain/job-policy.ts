import {
  JOB_ACTIONS,
  type JobAction,
  type JobPermissions,
  type JobStatus,
  PRE_LIVE_JOB_STATUSES,
} from '@recruit/contracts';
import { canTransition, isTerminal } from './job-state-machine';

/**
 * Which jobs a permission reaches (docs/lld-api.md §11.4):
 * - all: every job (platform admins);
 * - client: one client's jobs (client users, scope "org");
 * - people: jobs created by or assigned to these users, or for clients they manage
 *   ("own" = just me, "team" = the teams I lead).
 */
export type JobScope =
  | { kind: 'all' }
  | { kind: 'client'; clientOrgId: string }
  | { kind: 'people'; userIds: string[]; clientIds: string[] };

export interface ScopedJob {
  clientOrgId: string;
  createdBy: string | null;
  assigneeIds: string[];
}

export function jobInScope(scope: JobScope | null, job: ScopedJob): boolean {
  if (!scope) return false;
  switch (scope.kind) {
    case 'all':
      return true;
    case 'client':
      return job.clientOrgId === scope.clientOrgId;
    case 'people':
      return (
        (job.createdBy !== null && scope.userIds.includes(job.createdBy)) ||
        job.assigneeIds.some((id) => scope.userIds.includes(id)) ||
        scope.clientIds.includes(job.clientOrgId)
      );
  }
}

/** What the actor holds for this particular job, after scopes were applied. */
export interface JobRights {
  kind: 'internal' | 'client';
  userId: string;
  create: boolean;
  update: boolean;
  approve: boolean;
  assign: boolean;
}

export interface PolicyJob {
  status: JobStatus;
  createdBy: string | null;
}

/** Clients edit only before approval or when asked to change; we can also enrich later. */
const CLIENT_EDITABLE: JobStatus[] = ['draft', 'changes_requested'];

const isRequester = (job: PolicyJob, rights: JobRights) =>
  rights.create && job.createdBy === rights.userId;

/** FR-CLI-03 / FR-REC-02: may the actor change the job's content? */
export function canEdit(job: PolicyJob, rights: JobRights): boolean {
  if (isTerminal(job.status)) return false;
  if (rights.kind === 'client') {
    return CLIENT_EDITABLE.includes(job.status) && (rights.update || isRequester(job, rights));
  }
  return rights.update || (isRequester(job, rights) && CLIENT_EDITABLE.includes(job.status));
}

/** May the actor take `action` now (state and rights; the close outcome is checked later)? */
export function mayTake(job: PolicyJob, rights: JobRights, action: JobAction): boolean {
  if (!canTransition(job.status, action)) return false;
  switch (action) {
    case 'submit':
      return canEdit(job, rights);
    case 'approve':
    case 'request_changes':
      return rights.kind === 'internal' && rights.approve;
    case 'pause':
    case 'resume':
      return rights.update;
    case 'close':
      // Before approval the requester may withdraw their own job.
      return (
        rights.update || (PRE_LIVE_JOB_STATUSES.includes(job.status) && isRequester(job, rights))
      );
  }
}

/** The UI hint sent with a job. */
export function permissionsFor(job: PolicyJob, rights: JobRights): JobPermissions {
  return {
    edit: canEdit(job, rights),
    actions: JOB_ACTIONS.filter((action) => mayTake(job, rights, action)),
    assign: rights.kind === 'internal' && rights.assign && !isTerminal(job.status),
    clone: rights.create,
  };
}
