import {
  APPLICATION_ACTIONS,
  APPLICATION_STAGES,
  type ApplicationAction,
  type ApplicationStage,
  type ApplicationStatus,
  MANUAL_STAGES,
  STAGE_DEFINITIONS,
} from '@recruit/contracts';

/**
 * The application stage machine (docs/lld-api.md §11.2). Every stage or status change goes
 * through `decide`; nothing writes `stage` or `status` directly.
 */

export interface MachineState {
  stage: ApplicationStage;
  status: ApplicationStatus;
}

export interface MachineRights {
  /** applications.application.move on this job. */
  move: boolean;
  /** applications.application.skip_stage: skip manual stages, reopen closed applications. */
  skip: boolean;
}

export interface MachineContext {
  rights: MachineRights;
  /** The job is live or on hold; closed jobs only take closing actions. */
  jobOpen: boolean;
}

export type Decision =
  { ok: true; next: MachineState } | { ok: false; code: MachineErrorCode; message: string };

export type MachineErrorCode =
  | 'APPLICATION_FORBIDDEN'
  | 'APPLICATION_INVALID_MOVE'
  | 'APPLICATION_STAGE_LOCKED'
  | 'APPLICATION_SKIP_NOT_ALLOWED'
  | 'APPLICATION_JOB_CLOSED';

const order = (stage: ApplicationStage) => APPLICATION_STAGES.indexOf(stage);

/** From submission on, the client's process owns the stage; recruiters cannot drag it back. */
const CLIENT_SIDE_FROM = order('submitted');

const fail = (code: MachineErrorCode, message: string): Decision => ({ ok: false, code, message });

/** Manual stages strictly between two stages, which a forward move would skip. */
export function skippedStages(from: ApplicationStage, to: ApplicationStage): ApplicationStage[] {
  const [lo, hi] = [order(from), order(to)];
  return MANUAL_STAGES.filter((s) => order(s) > lo && order(s) < hi);
}

export function decide(
  state: MachineState,
  action: ApplicationAction,
  ctx: MachineContext,
  target?: ApplicationStage,
): Decision {
  if (!ctx.rights.move) {
    return fail('APPLICATION_FORBIDDEN', 'You cannot move applications on this job');
  }
  const closing = action === 'reject' || action === 'withdraw';
  if (!ctx.jobOpen && !closing) {
    return fail('APPLICATION_JOB_CLOSED', 'This job is closed; applications can only be closed');
  }
  const { stage, status } = state;

  switch (action) {
    case 'move': {
      if (!target) return fail('APPLICATION_INVALID_MOVE', 'Choose the stage to move to');
      if (status !== 'active') {
        return fail(
          'APPLICATION_INVALID_MOVE',
          status === 'on_hold'
            ? 'Take the application off hold before moving it'
            : 'Reopen the application before moving it',
        );
      }
      if (target === stage) return fail('APPLICATION_INVALID_MOVE', 'It is already at this stage');
      if (STAGE_DEFINITIONS[target].entry !== 'manual') {
        return fail(
          'APPLICATION_STAGE_LOCKED',
          `${STAGE_DEFINITIONS[target].name} is set by its own step, not by moving the card`,
        );
      }
      if (order(stage) >= CLIENT_SIDE_FROM) {
        return fail(
          'APPLICATION_STAGE_LOCKED',
          'The application is with the client; its stage follows their decisions',
        );
      }
      if (
        order(target) > order(stage) &&
        skippedStages(stage, target).length > 0 &&
        !ctx.rights.skip
      ) {
        const skipped = skippedStages(stage, target).map((s) => STAGE_DEFINITIONS[s].name);
        return fail(
          'APPLICATION_SKIP_NOT_ALLOWED',
          `Move it through ${skipped.join(', ')} first; only a team lead can skip stages`,
        );
      }
      return { ok: true, next: { stage: target, status } };
    }
    case 'hold':
      return status === 'active'
        ? { ok: true, next: { stage, status: 'on_hold' } }
        : fail('APPLICATION_INVALID_MOVE', 'Only an active application can be put on hold');
    case 'resume':
      return status === 'on_hold'
        ? { ok: true, next: { stage, status: 'active' } }
        : fail('APPLICATION_INVALID_MOVE', 'Only an application on hold can be resumed');
    case 'reject':
    case 'withdraw':
      return status === 'active' || status === 'on_hold'
        ? { ok: true, next: { stage, status: action === 'reject' ? 'rejected' : 'withdrawn' } }
        : fail('APPLICATION_INVALID_MOVE', 'This application is already closed');
    case 'reopen':
      if (status !== 'rejected' && status !== 'withdrawn') {
        return fail(
          'APPLICATION_INVALID_MOVE',
          'Only a rejected or withdrawn application can be reopened',
        );
      }
      return ctx.rights.skip
        ? { ok: true, next: { stage, status: 'active' } }
        : fail('APPLICATION_SKIP_NOT_ALLOWED', 'Only a team lead can reopen an application');
  }
}

/** The UI hint: actions and move targets that `decide` would accept now. */
export function allowedActions(state: MachineState, ctx: MachineContext) {
  const actions = APPLICATION_ACTIONS.filter((a) =>
    a === 'move'
      ? MANUAL_STAGES.some((s) => decide(state, 'move', ctx, s).ok)
      : decide(state, a, ctx).ok,
  );
  const stages = MANUAL_STAGES.filter((s) => decide(state, 'move', ctx, s).ok);
  return { actions, stages };
}

/**
 * Workflow stages and the stages their owning step may set them from (docs/lld-api.md §11.2).
 * AI screened is set by the worker from New; the rest by the steps in this API.
 */
export const WORKFLOW_ENTRY: Partial<Record<ApplicationStage, readonly ApplicationStage[]>> = {
  ai_screened: ['new'],
  consent_pending: ['l1_done'],
  qc_passed: ['l1_done', 'consent_pending'],
  submitted: ['qc_passed'],
  client_shortlisted: ['submitted'],
  // The first interview round set up after the client shortlisted the profile.
  interview: ['client_shortlisted'],
  // An offer may follow interviews, or come straight after a shortlist.
  offered: ['client_shortlisted', 'interview'],
  // Joining closes the application as a hire.
  joined: ['offered'],
};

/** May a workflow step move an active application into `target` now? */
export function decideWorkflow(state: MachineState, target: ApplicationStage): Decision {
  if (state.status !== 'active') {
    return fail('APPLICATION_INVALID_MOVE', 'Only an active application can move on');
  }
  const from = WORKFLOW_ENTRY[target];
  if (!from?.includes(state.stage)) {
    return fail(
      'APPLICATION_INVALID_MOVE',
      `${STAGE_DEFINITIONS[target].name} cannot follow ${STAGE_DEFINITIONS[state.stage].name}`,
    );
  }
  return { ok: true, next: { stage: target, status: target === 'joined' ? 'hired' : 'active' } };
}
