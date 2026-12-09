import { Injectable } from '@nestjs/common';
import { type ApplyRequest, type MyApplication, newId } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { checkAnswers } from '../domain/screening-answers';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationViews } from './application-views.service';

/**
 * FR-CAN-06: one-step apply with the saved profile. Required questions must be answered; a
 * knockout answer that misses does not block, it flags the application for the recruiter.
 */
@Injectable()
export class ApplyUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly views: ApplicationViews,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async execute(jobId: string, input: ApplyRequest): Promise<MyApplication> {
    const actor = this.access.actor('candidate');
    const job = await this.jobs.forApplying(jobId);
    const me = await this.candidates.self();
    const missing = [...(me.fullName ? [] : ['your name']), ...(me.hasResume ? [] : ['a resume'])];
    if (missing.length > 0) throw ApplicationErrors.profileIncomplete(missing);

    const existing = await this.repository.findByJobAndCandidate(job.id, me.id);
    if (existing) throw ApplicationErrors.duplicate(existing.id);

    const check = checkAnswers(job.questions, input.answers);
    if (check.problems.length > 0) throw ApplicationErrors.answers(check.problems);

    const id = newId();
    try {
      await this.repository.transaction(async (tx) => {
        await this.repository.create(
          {
            id,
            orgId: await this.access.tenantId(),
            jobId: job.id,
            candidateId: me.id,
            clientOrgId: job.clientOrgId,
            source: 'applied',
            stage: 'new',
            status: 'active',
            knockoutFailed: check.knockoutFailed,
            createdBy: actor.userId,
            updatedBy: actor.userId,
          },
          tx,
        );
        await this.repository.addAnswers(
          check.answers.map((a) => ({
            applicationId: id,
            questionId: BigInt(a.questionId),
            prompt: a.prompt,
            answer: a.answer,
            passed: a.passed,
          })),
          tx,
        );
        await this.repository.addHistory(
          {
            applicationId: id,
            fromStage: null,
            toStage: 'new',
            fromStatus: null,
            toStatus: 'active',
            actorId: actor.userId,
            actorType: 'candidate',
          },
          tx,
        );
        await this.audit.record(
          { action: 'applications.application.applied', entityType: 'application', entityId: id },
          tx,
        );
        await this.outbox.enqueue(tx, {
          type: 'application.created',
          aggregateType: 'application',
          aggregateId: id,
          payload: { v: 1, applicationId: id, jobId: job.id, candidateId: me.id },
        });
      });
    } catch (error) {
      // A double click: the other request created it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const row = await this.repository.findByJobAndCandidate(job.id, me.id);
        if (row) throw ApplicationErrors.duplicate(row.id);
      }
      throw error;
    }

    const rows = await this.repository.listForCandidate(await this.access.tenantId(), me.id);
    const [created] = this.views.mine(
      rows.filter((r) => r.id === id),
      new Map([[job.id, job]]),
    );
    if (!created) throw ApplicationErrors.notFound();
    return created;
  }
}
