import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ACTION_REASON_CATEGORY,
  addDays,
  type ApplicationStage,
  type ApplicationStatus,
  type ClientSubmissionStatus,
  CommonErrorCode,
  DEFAULT_REPLACEMENT_DAYS,
  FOLLOW_UP_DAYS,
  type MakeOfferRequest,
  newId,
  OFFER_ACTIONS_FROM,
  type OfferStatus,
  type RecordExitRequest,
  type RecordFollowUpRequest,
  type RecordJoiningRequest,
  type UpdateOfferRequest,
} from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { AppError } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { ContractDirectory, InvoiceDrafts, type JoiningForInvoice } from '../../billing';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { MasterRefs } from '../../masters';
import { ApplicationErrors } from '../domain/application-errors';
import { canMakeOffer, canRecordJoining, dbDate, isoDay } from '../domain/offer-rules';
import { type ApplicationRow, ApplicationsRepository } from '../infra/applications.repository';
import {
  type JoiningContextRow,
  type OfferContextRow,
  OffersRepository,
} from '../infra/offers.repository';
import { ApplicationMover } from './application-mover.service';

export interface OfferActor {
  userId: string;
  type: 'internal' | 'client' | 'candidate';
}

const notNow = (message: string) =>
  new AppError('OFFER_INVALID_CHANGE', message, { status: HttpStatus.CONFLICT });
const conflict = () =>
  new AppError(
    CommonErrorCode.CONFLICT,
    'This was changed by someone else. Reload and try again.',
    {
      status: HttpStatus.CONFLICT,
    },
  );
const lakhsToPaise = (l: number) => BigInt(Math.round(l * 10_000_000));

const OFFER_RESULT: Record<'accept' | 'decline' | 'revoke', OfferStatus> = {
  accept: 'accepted',
  decline: 'declined',
  revoke: 'revoked',
};

/**
 * The offer and joining steps (FR-CLI-10, FR-REC-17), whoever records them. Callers check who
 * may act; this service checks what the application and offer allow, and writes the change, the
 * stage move, the audit entry and the event in one transaction.
 */
@Injectable()
export class OfferWorkflow {
  constructor(
    private readonly offers: OffersRepository,
    private readonly applications: ApplicationsRepository,
    private readonly mover: ApplicationMover,
    private readonly masters: MasterRefs,
    private readonly contracts: ContractDirectory,
    private readonly invoices: InvoiceDrafts,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /** The client made an offer; the application moves to "Offered". */
  async make(
    app: ApplicationRow,
    clientStatus: ClientSubmissionStatus | null,
    input: MakeOfferRequest,
    actor: OfferActor,
  ): Promise<void> {
    const existing = await this.offers.offerFor(app.id);
    const allowed = canMakeOffer({
      stage: app.stage as ApplicationStage,
      status: app.status as ApplicationStatus,
      clientStatus,
      hasOffer: existing !== null,
    });
    if (!allowed) {
      throw notNow(
        existing
          ? 'An offer is already recorded for this application'
          : 'An offer follows the client shortlisting the profile',
      );
    }
    const id = newId();
    try {
      await this.applications.transaction(async (tx) => {
        await this.offers.createOffer(
          {
            id,
            orgId: app.orgId,
            applicationId: app.id,
            jobId: app.jobId,
            candidateId: app.candidateId,
            clientOrgId: app.clientOrgId,
            offeredCtcPaise: lakhsToPaise(input.offeredCtcLakhs),
            offerDate: dbDate(input.offerDate),
            expectedJoiningDate: input.expectedJoiningDate
              ? dbDate(input.expectedJoiningDate)
              : null,
            notes: input.notes,
            createdBy: actor.userId,
            createdByType: actor.type,
          },
          tx,
        );
        await this.mover.advance(
          app,
          'offered',
          actor,
          { note: `Offer of ${input.offeredCtcLakhs} lakh` },
          tx,
        );
        await this.audit.record(
          {
            action: 'offers.offer.made',
            entityType: 'offer',
            entityId: id,
            orgId: app.orgId,
            actorId: actor.userId,
            after: {
              applicationId: app.id,
              offeredCtcPaise: lakhsToPaise(input.offeredCtcLakhs).toString(),
              offerDate: input.offerDate,
              expectedJoiningDate: input.expectedJoiningDate,
            },
          },
          tx,
        );
        await this.outbox.enqueue(tx, {
          type: 'offer.made',
          aggregateType: 'offer',
          aggregateId: id,
          payload: { v: 1, offerId: id },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw notNow('An offer is already recorded for this application');
      }
      throw error;
    }
  }

  /** Accepted, declined (closes as the candidate's drop), revoked (as the client's), or new terms. */
  async update(offer: OfferContextRow, input: UpdateOfferRequest, actor: OfferActor) {
    const status = offer.status as OfferStatus;
    if (
      offer.joining ||
      offer.application.status !== 'active' ||
      !OFFER_ACTIONS_FROM[status].includes(input.action)
    ) {
      throw notNow(`A ${status} offer cannot be changed that way`);
    }
    const reasonCodeId =
      input.action === 'decline' || input.action === 'revoke'
        ? await this.reason(input.reasonId, input.action === 'decline' ? 'withdraw' : 'reject')
        : null;
    const data: Prisma.OfferUncheckedUpdateManyInput =
      input.action === 'update'
        ? {
            ...(input.offeredCtcLakhs !== undefined
              ? { offeredCtcPaise: lakhsToPaise(input.offeredCtcLakhs) }
              : {}),
            ...(input.expectedJoiningDate !== undefined
              ? {
                  expectedJoiningDate: input.expectedJoiningDate
                    ? dbDate(input.expectedJoiningDate)
                    : null,
                }
              : {}),
          }
        : {
            status: OFFER_RESULT[input.action],
            respondedAt: new Date(),
            reasonCodeId,
            ...(input.note ? { notes: input.note } : {}),
          };
    const next = input.action === 'update' ? status : OFFER_RESULT[input.action];

    await this.applications.transaction(async (tx) => {
      if (
        !(await this.offers.updateOffer(
          offer.id,
          input.version,
          { ...data, updatedBy: actor.userId },
          tx,
        ))
      ) {
        throw conflict();
      }
      if (reasonCodeId) {
        const app = await this.applications.find(offer.orgId, offer.applicationId, tx);
        if (!app) throw ApplicationErrors.notFound();
        await this.mover.closeInWorkflow(
          app,
          input.action === 'decline' ? 'withdraw' : 'reject',
          actor,
          reasonCodeId,
          input.note,
          tx,
        );
      }
      await this.audit.record(
        {
          action: `offers.offer.${input.action}`,
          entityType: 'offer',
          entityId: offer.id,
          orgId: offer.orgId,
          actorId: actor.userId,
          before: {
            status,
            offeredCtcPaise: offer.offeredCtcPaise.toString(),
            expectedJoiningDate: offer.expectedJoiningDate
              ? isoDay(offer.expectedJoiningDate)
              : null,
          },
          after: {
            status: next,
            ...(input.offeredCtcLakhs !== undefined
              ? { offeredCtcPaise: lakhsToPaise(input.offeredCtcLakhs).toString() }
              : {}),
            ...(input.expectedJoiningDate !== undefined
              ? { expectedJoiningDate: input.expectedJoiningDate }
              : {}),
          },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'offer.updated',
        aggregateType: 'offer',
        aggregateId: offer.id,
        payload: { v: 1, offerId: offer.id, status: input.action === 'update' ? 'updated' : next },
      });
    });
  }

  /**
   * Joined: the application becomes a hire, the guarantee starts and the day 1/30/60/90
   * check-ins are planned. Did not join: closed as the candidate's drop.
   */
  async recordJoining(
    app: ApplicationRow,
    input: RecordJoiningRequest,
    actor: OfferActor,
  ): Promise<void> {
    const offer = await this.offers.offerFor(app.id);
    if (
      !offer ||
      !canRecordJoining({
        offerStatus: offer.status as OfferStatus,
        appStatus: app.status as ApplicationStatus,
        hasJoining: offer.joining !== null,
      })
    ) {
      throw notNow('Joining is recorded once the candidate has accepted the offer');
    }
    const reasonCodeId =
      input.outcome === 'no_show' ? await this.reason(input.reasonId, 'withdraw') : null;
    const joinedOn = input.outcome === 'joined' ? (input.joinedOn ?? null) : null;
    if (joinedOn && joinedOn < isoDay(offer.offerDate)) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'Joining comes after the offer', {
        status: HttpStatus.BAD_REQUEST,
        details: { issues: [{ path: 'joinedOn', message: 'Joining comes after the offer' }] },
      });
    }
    // The client's contract sets the guarantee; the default stands in without one (FR-ADM-02).
    const contract = joinedOn ? await this.contracts.activeOn(app.clientOrgId, joinedOn) : null;
    const days = contract?.replacementDays ?? DEFAULT_REPLACEMENT_DAYS;
    const id = newId();
    const invoice = joinedOn ? await this.invoiceFor(app, offer, joinedOn, id, actor) : null;
    await this.applications.transaction(async (tx) => {
      await this.offers.createJoining(
        {
          id,
          orgId: app.orgId,
          applicationId: app.id,
          offerId: offer.id,
          jobId: app.jobId,
          candidateId: app.candidateId,
          clientOrgId: app.clientOrgId,
          status: input.outcome,
          joinedOn: joinedOn ? dbDate(joinedOn) : null,
          replacementDays: days,
          replacementDueBy: joinedOn ? dbDate(addDays(joinedOn, days)) : null,
          reasonCodeId,
          note: input.note,
          createdBy: actor.userId,
        },
        joinedOn
          ? FOLLOW_UP_DAYS.map((day) => ({
              id: newId(),
              day,
              dueOn: dbDate(addDays(joinedOn, day)),
            }))
          : [],
        tx,
      );
      // FR-ADM-09: the placement invoice is drafted with the joining, for finance to issue.
      if (invoice) await this.invoices.draft(invoice.joining, invoice.prepared, tx);
      if (input.outcome === 'joined') {
        await this.mover.advance(app, 'joined', actor, { note: `Joined on ${joinedOn}` }, tx);
      } else if (reasonCodeId) {
        await this.mover.closeInWorkflow(app, 'withdraw', actor, reasonCodeId, input.note, tx);
      }
      await this.audit.record(
        {
          action: `offers.joining.${input.outcome}`,
          entityType: 'joining',
          entityId: id,
          orgId: app.orgId,
          actorId: actor.userId,
          after: { applicationId: app.id, joinedOn, replacementDays: days },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'joining.recorded',
        aggregateType: 'joining',
        aggregateId: id,
        payload: { v: 1, joiningId: id, status: input.outcome },
      });
    });
  }

  private async invoiceFor(
    app: ApplicationRow,
    offer: { offeredCtcPaise: bigint },
    joinedOn: string,
    joiningId: string,
    actor: OfferActor,
  ) {
    const [jobs, cards] = await Promise.all([
      this.jobs.many([app.jobId]),
      this.candidates.cards([app.candidateId]),
    ]);
    const joining: JoiningForInvoice = {
      joiningId,
      orgId: app.orgId,
      clientOrgId: app.clientOrgId,
      joinedOn,
      offeredCtcPaise: Number(offer.offeredCtcPaise),
      candidateName: cards.get(app.candidateId)?.fullName ?? null,
      jobTitle: jobs.get(app.jobId)?.title ?? 'the role',
      actorId: actor.userId,
    };
    const prepared = await this.invoices.prepare(joining);
    return prepared ? { joining, prepared } : null;
  }

  /** The hire left; inside the guarantee a replacement is owed. */
  async exit(joining: JoiningContextRow, input: RecordExitRequest, actor: OfferActor) {
    if (joining.status !== 'joined' || !joining.joinedOn) {
      throw notNow('Only a current hire can be recorded as leaving');
    }
    if (input.exitDate < isoDay(joining.joinedOn)) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'They left after joining', {
        status: HttpStatus.BAD_REQUEST,
        details: { issues: [{ path: 'exitDate', message: 'They left after joining' }] },
      });
    }
    const owed =
      joining.replacementDueBy !== null && input.exitDate <= isoDay(joining.replacementDueBy);
    await this.applications.transaction(async (tx) => {
      const ok = await this.offers.updateJoining(
        joining.id,
        input.version,
        {
          status: 'exited',
          exitDate: dbDate(input.exitDate),
          exitReason: input.reason,
          replacementOwed: owed,
          updatedBy: actor.userId,
        },
        tx,
      );
      if (!ok) throw conflict();
      await this.audit.record(
        {
          action: 'offers.joining.exited',
          entityType: 'joining',
          entityId: joining.id,
          orgId: joining.orgId,
          actorId: actor.userId,
          after: { exitDate: input.exitDate, replacementOwed: owed },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'joining.exited',
        aggregateType: 'joining',
        aggregateId: joining.id,
        payload: { v: 1, joiningId: joining.id, replacementDue: owed },
      });
    });
  }

  /** FR-REC-17: one post-joining check-in. */
  async followUp(
    followUp: { id: string; joiningId: string; joining: { status: string; orgId: string } },
    input: RecordFollowUpRequest,
    actor: OfferActor,
  ): Promise<void> {
    if (followUp.joining.status !== 'joined') {
      throw notNow('Check-ins are for current hires');
    }
    await this.applications.transaction(async (tx) => {
      const ok = await this.offers.recordFollowUp(
        followUp.id,
        { outcome: input.outcome, note: input.note, doneBy: actor.userId },
        tx,
      );
      if (!ok) throw notNow('This check-in is already recorded');
      await this.audit.record(
        {
          action: 'offers.follow_up.recorded',
          entityType: 'joining',
          entityId: followUp.joiningId,
          orgId: followUp.joining.orgId,
          actorId: actor.userId,
          after: { followUpId: followUp.id, outcome: input.outcome },
        },
        tx,
      );
    });
  }

  /** The reason must be active and from the list the closing action uses. */
  private async reason(
    reasonId: string | undefined,
    action: 'reject' | 'withdraw',
  ): Promise<bigint> {
    const ref = reasonId
      ? (await this.masters.resolve('reason-codes', [reasonId])).get(reasonId)
      : undefined;
    if (!ref?.isActive || ref.category !== ACTION_REASON_CATEGORY[action]) {
      throw ApplicationErrors.reason();
    }
    return BigInt(ref.id);
  }
}
