import type { ApplicationStage, ApplicationStatus, ConsentStatus } from '@recruit/contracts';

export interface SubmitFacts {
  stage: ApplicationStage;
  status: ApplicationStatus;
  jobOpen: boolean;
  consent: ConsentStatus | null;
  /** Another recruiter owns this candidate for the client right now. */
  ownedByOther: boolean;
  /** This candidate already went to the client inside the ownership window (another job). */
  recentlySubmitted: boolean;
}

/**
 * What stands between an application and the client (docs/lld-api.md §11.2): QC passed, an
 * accepted consent for this client, no active ownership by another recruiter, and no recent
 * submission of the same person to the same client. Empty when it can go.
 */
export function submitBlockers(f: SubmitFacts): string[] {
  const blockers: string[] = [];
  if (!f.jobOpen) blockers.push('The job is closed');
  if (f.status !== 'active') blockers.push('The application is not active');
  if (f.stage !== 'qc_passed') blockers.push('It has to pass QC first');
  if (f.consent !== 'accepted') {
    blockers.push(
      f.consent === 'pending'
        ? 'The candidate has not approved sharing yet'
        : f.consent === 'declined'
          ? 'The candidate declined sharing with this client'
          : 'Ask the candidate to approve sharing first',
    );
  }
  if (f.ownedByOther) blockers.push('Another recruiter owns this candidate for this client');
  if (f.recentlySubmitted) blockers.push('This candidate was already sent to this client recently');
  return blockers;
}
