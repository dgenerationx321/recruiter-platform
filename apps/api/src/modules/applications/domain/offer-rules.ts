import {
  type ApplicationStage,
  type ApplicationStatus,
  type ClientSubmissionStatus,
  OFFER_ACTIONS_FROM,
  type OfferAction,
  type OfferStatus,
} from '@recruit/contracts';

/**
 * Offer and joining rules (FR-CLI-10, FR-REC-17). An offer follows a client shortlist (with or
 * without interviews); joining follows an accepted offer.
 */

export const OFFER_STAGES: readonly ApplicationStage[] = ['client_shortlisted', 'interview'];

export function canMakeOffer(app: {
  stage: ApplicationStage;
  status: ApplicationStatus;
  clientStatus: ClientSubmissionStatus | null;
  hasOffer: boolean;
}): boolean {
  return (
    app.status === 'active' &&
    OFFER_STAGES.includes(app.stage) &&
    app.clientStatus === 'shortlisted' &&
    !app.hasOffer
  );
}

export function offerActions(status: OfferStatus, appActive: boolean): OfferAction[] {
  return appActive ? [...OFFER_ACTIONS_FROM[status]] : [];
}

/** Joining is recorded once, after the candidate accepted, while the application is open. */
export function canRecordJoining(input: {
  offerStatus: OfferStatus;
  appStatus: ApplicationStatus;
  hasJoining: boolean;
}): boolean {
  return input.offerStatus === 'accepted' && input.appStatus === 'active' && !input.hasJoining;
}

/** An ISO date ("2026-12-20") as the UTC midnight the database stores for a DATE. */
export function dbDate(isoDay: string): Date {
  return new Date(`${isoDay}T00:00:00.000Z`);
}

/** A database DATE back to an ISO date. */
export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}
