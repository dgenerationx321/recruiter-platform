import {
  type JobAction,
  type JobCloseOutcome,
  type JobStatus,
  TERMINAL_JOB_STATUSES,
} from '@recruit/contracts';
import { JobErrors } from './job-errors';

/**
 * Job lifecycle (docs/lld-api.md §11.1). The only place that decides a job's next status; use
 * cases never write `status` without asking it first.
 *
 *   draft ─submit→ pending_approval ─approve→ live ─pause→ on_hold ─resume→ live
 *                  pending_approval ─request_changes→ changes_requested ─submit→ pending_approval
 *   live | on_hold ─close(filled)→ filled
 *   any open status ─close(cancelled)→ cancelled
 *
 * Changes requested goes straight back to Pending approval on resubmit (the diagram's detour
 * through Draft adds a click and no information; ADR 0005).
 */
const TRANSITIONS: Record<Exclude<JobAction, 'close'>, { from: JobStatus[]; to: JobStatus }> = {
  submit: { from: ['draft', 'changes_requested'], to: 'pending_approval' },
  approve: { from: ['pending_approval'], to: 'live' },
  request_changes: { from: ['pending_approval'], to: 'changes_requested' },
  pause: { from: ['live'], to: 'on_hold' },
  resume: { from: ['on_hold'], to: 'live' },
};

const FILLABLE: JobStatus[] = ['live', 'on_hold'];

export function isTerminal(status: JobStatus): boolean {
  return TERMINAL_JOB_STATUSES.includes(status);
}

/** Whether `action` is possible from `from` at all, ignoring who asks. */
export function canTransition(from: JobStatus, action: JobAction): boolean {
  if (action === 'close') return !isTerminal(from);
  return TRANSITIONS[action].from.includes(from);
}

/** The status after `action`, or JOB_INVALID_TRANSITION. */
export function nextStatus(
  from: JobStatus,
  action: JobAction,
  outcome?: JobCloseOutcome,
): JobStatus {
  if (action === 'close') {
    if (isTerminal(from)) throw JobErrors.invalidTransition(from, action);
    if (outcome === 'filled' && !FILLABLE.includes(from)) {
      throw JobErrors.invalidTransition(from, action);
    }
    return outcome ?? 'cancelled';
  }
  const rule = TRANSITIONS[action];
  if (!rule.from.includes(from)) throw JobErrors.invalidTransition(from, action);
  return rule.to;
}
