import { Injectable } from '@nestjs/common';
import {
  ACTION_REASON_CATEGORY,
  type ApplicationAction,
  type ApplicationStage,
  type ApplicationStatus,
} from '@recruit/contracts';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import type { GateJob } from '../../jobs';
import { MasterRefs } from '../../masters';
import { ApplicationErrors } from '../domain/application-errors';
import { decide, decideWorkflow, type MachineRights } from '../domain/stage-machine';
import type { DbClient } from '@recruit/db';
import { type ApplicationRow, ApplicationsRepository } from '../infra/applications.repository';

export interface MoveInput {
  action: ApplicationAction;
  stage?: ApplicationStage | undefined;
  reasonId?: string | undefined;
  note?: string | undefined;
  version: number;
}

export interface MoveActor {
  userId: string;
  type: 'internal' | 'candidate';
  rights: MachineRights;
}

/**
 * The one path for a stage or status change (FR-REC-09): checks the reason, asks the stage
 * machine, then writes the change, its history, the audit entry and the event together.
 */
@Injectable()
export class ApplicationMover {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly masters: MasterRefs,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async move(app: ApplicationRow, job: GateJob, input: MoveInput, actor: MoveActor): Promise<void> {
    const reasonCodeId = await this.reason(input);
    const from = { stage: app.stage as ApplicationStage, status: app.status as ApplicationStatus };
    const decision = decide(
      from,
      input.action,
      { rights: actor.rights, jobOpen: job.open },
      input.stage,
    );
    if (!decision.ok) throw ApplicationErrors.machine(decision.code, decision.message);
    const to = decision.next;

    await this.repository.transaction(async (tx) => {
      const ok = await this.repository.moveIfVersion(app.id, input.version, to, actor.userId, tx);
      if (!ok) throw ApplicationErrors.versionConflict();
      await this.repository.addHistory(
        {
          applicationId: app.id,
          fromStage: from.stage,
          toStage: to.stage,
          fromStatus: from.status,
          toStatus: to.status,
          reasonCodeId,
          note: input.note ?? null,
          actorId: actor.userId,
          actorType: actor.type,
        },
        tx,
      );
      await this.audit.record(
        {
          action: `applications.application.${input.action}`,
          entityType: 'application',
          entityId: app.id,
          orgId: app.orgId,
          before: from,
          after: { ...to, ...(reasonCodeId ? { reasonCodeId: reasonCodeId.toString() } : {}) },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'application.stage_changed',
        aggregateType: 'application',
        aggregateId: app.id,
        payload: { v: 1, applicationId: app.id, from, to },
      });
    });
  }

  /**
   * A workflow step (QC, consent, submission) moves the application into the stage it owns,
   * inside the step's own transaction. The stage machine checks where it may come from.
   */
  async advance(
    app: ApplicationRow,
    target: ApplicationStage,
    actor: { userId: string; type: 'internal' | 'client' | 'candidate' },
    extra: { note?: string | null; reasonCodeId?: bigint | null },
    tx: DbClient,
  ): Promise<void> {
    const from = { stage: app.stage as ApplicationStage, status: app.status as ApplicationStatus };
    const decision = decideWorkflow(from, target);
    if (!decision.ok) throw ApplicationErrors.machine(decision.code, decision.message);
    const ok = await this.repository.moveIfVersion(
      app.id,
      app.version,
      decision.next,
      actor.userId,
      tx,
    );
    if (!ok) throw ApplicationErrors.versionConflict();
    await this.repository.addHistory(
      {
        applicationId: app.id,
        fromStage: from.stage,
        toStage: decision.next.stage,
        fromStatus: from.status,
        toStatus: decision.next.status,
        reasonCodeId: extra.reasonCodeId ?? null,
        note: extra.note ?? null,
        actorId: actor.userId,
        actorType: actor.type,
      },
      tx,
    );
    await this.outbox.enqueue(tx, {
      type: 'application.stage_changed',
      aggregateType: 'application',
      aggregateId: app.id,
      payload: { v: 1, applicationId: app.id, from, to: decision.next },
    });
  }

  /**
   * The client rejects a submitted application (FR-CLI-07): the same close as ours, recorded as
   * the client's, inside the decision's transaction.
   */
  rejectByClient(
    app: ApplicationRow,
    actorId: string,
    reasonCodeId: bigint,
    note: string | null,
    tx: DbClient,
  ): Promise<void> {
    return this.closeInWorkflow(
      app,
      'reject',
      { userId: actorId, type: 'client' },
      reasonCodeId,
      note,
      tx,
    );
  }

  /**
   * A workflow step closes the application with a reason (an offer declined or revoked, a
   * no-show), inside the step's own transaction.
   */
  async closeInWorkflow(
    app: ApplicationRow,
    action: 'reject' | 'withdraw',
    actor: { userId: string; type: 'internal' | 'client' | 'candidate' },
    reasonCodeId: bigint,
    note: string | null,
    tx: DbClient,
  ): Promise<void> {
    const from = { stage: app.stage as ApplicationStage, status: app.status as ApplicationStatus };
    const decision = decide(from, action, { rights: { move: true, skip: false }, jobOpen: true });
    if (!decision.ok) throw ApplicationErrors.machine(decision.code, decision.message);
    const ok = await this.repository.moveIfVersion(
      app.id,
      app.version,
      decision.next,
      actor.userId,
      tx,
    );
    if (!ok) throw ApplicationErrors.versionConflict();
    await this.repository.addHistory(
      {
        applicationId: app.id,
        fromStage: from.stage,
        toStage: decision.next.stage,
        fromStatus: from.status,
        toStatus: decision.next.status,
        reasonCodeId,
        note,
        actorId: actor.userId,
        actorType: actor.type,
      },
      tx,
    );
    await this.outbox.enqueue(tx, {
      type: 'application.stage_changed',
      aggregateType: 'application',
      aggregateId: app.id,
      payload: { v: 1, applicationId: app.id, from, to: decision.next },
    });
  }

  /** Closing needs an active reason from the action's list; other actions take none. */
  private async reason(input: MoveInput): Promise<bigint | null> {
    if (input.action !== 'reject' && input.action !== 'withdraw') return null;
    if (!input.reasonId) throw ApplicationErrors.reason();
    const ref = (await this.masters.resolve('reason-codes', [input.reasonId])).get(input.reasonId);
    if (!ref?.isActive || ref.category !== ACTION_REASON_CATEGORY[input.action]) {
      throw ApplicationErrors.reason();
    }
    return BigInt(ref.id);
  }
}
