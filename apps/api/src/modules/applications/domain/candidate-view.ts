import {
  type ApplicationStage,
  type ApplicationStatus,
  type CandidateTimelineStep,
  REJECTION_NOTICE_DELAY_HOURS,
  STAGE_DEFINITIONS,
} from '@recruit/contracts';

const DELAY_MS = REJECTION_NOTICE_DELAY_HOURS * 60 * 60 * 1000;

export interface CandidateLabel {
  label: string;
  state: 'active' | 'action_needed' | 'closed';
}

/**
 * What the candidate sees for a stage and status (docs/prd.md §4.2). A rejection reads
 * "Under review" until the notice delay has passed, then "Not selected".
 */
export function candidateLabel(
  stage: ApplicationStage,
  status: ApplicationStatus,
  changedAt: Date,
  now: Date,
): CandidateLabel {
  switch (status) {
    case 'rejected':
      return now.getTime() - changedAt.getTime() >= DELAY_MS
        ? { label: 'Not selected', state: 'closed' }
        : { label: 'Under review', state: 'active' };
    case 'withdrawn':
      return { label: 'Withdrawn', state: 'closed' };
    case 'hired':
      return { label: 'Joined', state: 'closed' };
    case 'on_hold':
      return { label: 'Under review', state: 'active' };
    case 'active':
      return {
        label: STAGE_DEFINITIONS[stage].candidateLabel,
        state: stage === 'consent_pending' ? 'action_needed' : 'active',
      };
  }
}

export interface HistoryStep {
  toStage: ApplicationStage;
  toStatus: ApplicationStatus;
  at: Date;
}

/**
 * The candidate's timeline: each change as they would have seen it, with repeats folded
 * ("Under review" three times is one step) and a fresh rejection left out until it is told.
 */
export function candidateTimeline(steps: HistoryStep[], now: Date): CandidateTimelineStep[] {
  const out: CandidateTimelineStep[] = [];
  for (const step of steps) {
    if (step.toStatus === 'rejected' && now.getTime() - step.at.getTime() < DELAY_MS) continue;
    const { label } = candidateLabel(step.toStage, step.toStatus, step.at, now);
    if (out.at(-1)?.label === label) continue;
    out.push({ label, at: step.at.toISOString() });
  }
  return out;
}
