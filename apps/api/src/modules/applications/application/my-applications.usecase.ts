import { Injectable } from '@nestjs/common';
import type { MyApplication, WithdrawApplicationRequest } from '@recruit/contracts';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationMover } from './application-mover.service';
import { ApplicationViews } from './application-views.service';

/** FR-CAN-07: the candidate's applications, and withdrawing one. */
@Injectable()
export class MyApplicationsUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly mover: ApplicationMover,
    private readonly views: ApplicationViews,
  ) {}

  async list(): Promise<MyApplication[]> {
    this.access.actor('candidate');
    const me = await this.candidates.self();
    const rows = await this.repository.listForCandidate(await this.access.tenantId(), me.id);
    const jobs = await this.jobs.many(rows.map((r) => r.jobId));
    return this.views.mine(rows, jobs);
  }

  async withdraw(id: string, input: WithdrawApplicationRequest): Promise<MyApplication> {
    const actor = this.access.actor('candidate');
    const me = await this.candidates.self();
    const orgId = await this.access.tenantId();
    const app = await this.repository.find(orgId, id);
    if (!app || app.candidateId !== me.id) throw ApplicationErrors.notFound();
    const jobs = await this.jobs.many([app.jobId]);
    const job = jobs.get(app.jobId);
    if (!job) throw ApplicationErrors.notFound();

    // A rejection still inside its notice delay reads as open to the candidate; withdrawing
    // it changes nothing rather than revealing the decision early.
    if (app.status !== 'rejected') {
      await this.mover.move(
        app,
        job,
        { action: 'withdraw', reasonId: input.reasonId, version: app.version },
        { userId: actor.userId, type: 'candidate', rights: { move: true, skip: false } },
      );
    }
    const rows = await this.repository.listForCandidate(orgId, me.id);
    const [view] = this.views.mine(
      rows.filter((r) => r.id === id),
      jobs,
    );
    if (!view) throw ApplicationErrors.notFound();
    return view;
  }
}
