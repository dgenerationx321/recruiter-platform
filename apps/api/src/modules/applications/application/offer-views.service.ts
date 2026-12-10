import { Injectable } from '@nestjs/common';
import {
  canUploadJoiningDocs,
  addDays,
  type ApplicationStatus,
  type CandidateOffer,
  type FollowUpOutcome,
  istToday,
  type JoiningItem,
  type JoiningStatus,
  type OfferItem,
  type OfferStatus,
  type PersonRef,
} from '@recruit/contracts';
import { UserDirectory } from '../../auth';
import { MasterRefs } from '../../masters';
import { canRecordJoining, isoDay, offerActions } from '../domain/offer-rules';
import type { JoiningRow, OfferRow } from '../infra/offers.repository';

/** Builds offer and joining responses, resolving people and reasons in one batch. */
@Injectable()
export class OfferViews {
  constructor(
    private readonly people: UserDirectory,
    private readonly masters: MasterRefs,
  ) {}

  async build(
    offer: OfferRow | null,
    joining: JoiningRow | null,
    ctx: { manage: boolean; appStatus: ApplicationStatus; now?: Date },
  ): Promise<{ offer: OfferItem | null; joining: JoiningItem | null }> {
    if (!offer) return { offer: null, joining: null };
    const reasonIds = [offer.reasonCodeId, joining?.reasonCodeId].flatMap((r) =>
      r ? [r.toString()] : [],
    );
    const [people, reasons] = await Promise.all([
      this.people.findMany([
        offer.createdBy,
        ...(joining?.followUps.flatMap((f) => (f.doneBy ? [f.doneBy] : [])) ?? []),
      ]),
      this.masters.resolve('reason-codes', reasonIds),
    ]);
    const person = (id: string | null): PersonRef | null => {
      const user = id ? people.get(id) : undefined;
      return user ? { id: user.id, fullName: user.fullName, email: user.email } : null;
    };
    const reason = (id: bigint | null) => {
      const ref = id ? reasons.get(id.toString()) : undefined;
      return ref ? { id: ref.id, name: ref.name } : null;
    };
    const today = istToday(ctx.now);
    const status = offer.status as OfferStatus;
    const active = ctx.appStatus === 'active';

    const offerItem: OfferItem = {
      id: offer.id,
      status,
      offeredCtcPaise: Number(offer.offeredCtcPaise),
      offerDate: isoDay(offer.offerDate),
      expectedJoiningDate: offer.expectedJoiningDate ? isoDay(offer.expectedJoiningDate) : null,
      notes: offer.notes,
      reason: reason(offer.reasonCodeId),
      createdBy: person(offer.createdBy),
      updatedAt: offer.updatedAt.toISOString(),
      version: offer.version,
      can: {
        // Once joining is recorded the offer is history.
        actions: ctx.manage && !joining ? offerActions(status, active) : [],
        recordJoining:
          ctx.manage &&
          canRecordJoining({
            offerStatus: status,
            appStatus: ctx.appStatus,
            hasJoining: joining !== null,
          }),
      },
    };

    const joiningItem: JoiningItem | null = joining
      ? {
          id: joining.id,
          status: joining.status as JoiningStatus,
          joinedOn: joining.joinedOn ? isoDay(joining.joinedOn) : null,
          replacementDays: joining.replacementDays,
          guaranteeEndsOn: joining.replacementDueBy ? isoDay(joining.replacementDueBy) : null,
          exitDate: joining.exitDate ? isoDay(joining.exitDate) : null,
          exitReason: joining.exitReason,
          replacementDue: joining.replacementOwed,
          reason: reason(joining.reasonCodeId),
          followUps: joining.followUps.map((f) => {
            const dueOn = isoDay(f.dueOn);
            const pending = f.doneAt === null;
            return {
              id: f.id,
              day: f.day,
              dueOn,
              outcome: f.outcome as FollowUpOutcome | null,
              note: f.note,
              doneBy: person(f.doneBy),
              doneAt: f.doneAt?.toISOString() ?? null,
              overdue: pending && dueOn < today && joining.status === 'joined',
              // A check-in can be logged up to a week early.
              can: {
                record:
                  ctx.manage &&
                  pending &&
                  joining.status === 'joined' &&
                  addDays(today, 7) >= dueOn,
              },
            };
          }),
          version: joining.version,
          can: { exit: ctx.manage && joining.status === 'joined' },
        }
      : null;

    return { offer: offerItem, joining: joiningItem };
  }

  /** What the candidate sees: their offer's terms and joining date, nothing internal. */
  forCandidate(
    offer: OfferRow | null,
    joining: { joinedOn: Date | null; status: string } | null,
    appStatus: string,
  ): CandidateOffer | null {
    if (!offer || offer.status === 'revoked') return null;
    const status = offer.status as OfferStatus;
    return {
      id: offer.id,
      version: offer.version,
      offerDate: isoDay(offer.offerDate),
      canRespond: status === 'made' && appStatus === 'active',
      canUpload: canUploadJoiningDocs(status, joining?.status ?? null),
      status,
      offeredCtcPaise: Number(offer.offeredCtcPaise),
      expectedJoiningDate: offer.expectedJoiningDate ? isoDay(offer.expectedJoiningDate) : null,
      joinedOn:
        joining?.status !== 'no_show' && joining?.joinedOn ? isoDay(joining.joinedOn) : null,
    };
  }
}
