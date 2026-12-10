import { HttpStatus, Injectable } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError, type RequestActor, RequestContext } from '@recruit/server-core';
import { type GateJob, JobGate } from '../../jobs';
import { ClientDirectory } from '../../organizations';
import type { MachineRights } from '../domain/stage-machine';

export interface AccessRights extends MachineRights {
  tag: boolean;
  decideQc: boolean;
  submit: boolean;
  /** interviews.interview.manage on this job. */
  interview: boolean;
  /** offers.offer.manage on this job. */
  offer: boolean;
}

/** Who is acting, and what they may do with a job's applications. */
@Injectable()
export class ApplicationAccess {
  constructor(
    private readonly jobs: JobGate,
    private readonly clients: ClientDirectory,
  ) {}

  /** The recruiting agency's org, which owns every application row. */
  tenantId(): Promise<string> {
    return this.clients.platformOrgId();
  }

  actor(kind: 'internal' | 'candidate'): RequestActor {
    const actor = RequestContext.requireActor();
    if (actor.userType !== kind) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'This is not available to you', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return actor;
  }

  async rights(job: GateJob): Promise<AccessRights> {
    const [move, skip, tag, decideQc, submit, interview, offer] = await Promise.all([
      this.jobs.allows(job, 'applications.application.move'),
      this.jobs.allows(job, 'applications.application.skip_stage'),
      this.jobs.allows(job, 'applications.application.create'),
      this.jobs.allows(job, 'screening.qc.decide'),
      this.jobs.allows(job, 'submissions.submission.create'),
      this.jobs.allows(job, 'interviews.interview.manage'),
      this.jobs.allows(job, 'offers.offer.manage'),
    ]);
    return { move, skip, tag, decideQc, submit, interview, offer };
  }
}
