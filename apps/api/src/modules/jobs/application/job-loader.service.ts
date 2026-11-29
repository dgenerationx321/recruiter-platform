import { Injectable } from '@nestjs/common';
import type { ClientJobDetail, InternalJobDetail } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { JobErrors } from '../domain/job-errors';
import { jobInScope, type JobRights, type ScopedJob } from '../domain/job-policy';
import { type JobRecord, JobsRepository } from '../infra/jobs.repository';
import { type JobAudience, JobAccess } from './job-access.service';
import { JobViews } from './job-views.service';

export interface LoadedJob {
  job: JobRecord;
  rights: JobRights;
}

export function scopedJob(job: JobRecord): ScopedJob {
  return {
    clientOrgId: job.clientOrgId,
    createdBy: job.createdBy,
    assigneeIds: job.assignments.map((a) => a.userId),
  };
}

/**
 * Loads one job the caller may read, with their rights on it. A job outside the caller's scope
 * is "not found", so ids of other clients' jobs reveal nothing.
 */
@Injectable()
export class JobLoader {
  constructor(
    private readonly repository: JobsRepository,
    private readonly access: JobAccess,
    private readonly views: JobViews,
  ) {}

  async load(id: string, audience: JobAudience): Promise<LoadedJob> {
    this.access.actor(audience);
    const job = await this.repository.find(id, await this.access.tenantId());
    if (!job || !jobInScope(await this.access.scopeFor('jobs.job.read'), scopedJob(job))) {
      throw JobErrors.notFound();
    }
    return { job, rights: await this.access.rightsFor(scopedJob(job), audience) };
  }

  /** Re-reads a job inside a write transaction, after the change. */
  async reload(id: string, db: DbClient): Promise<JobRecord> {
    const job = await this.repository.find(id, await this.access.tenantId(), db);
    if (!job) throw JobErrors.notFound();
    return job;
  }

  /** The detail response for the audience, with rights recomputed for the changed job. */
  async view(job: JobRecord, audience: 'internal'): Promise<InternalJobDetail>;
  async view(job: JobRecord, audience: 'client'): Promise<ClientJobDetail>;
  async view(job: JobRecord, audience: JobAudience): Promise<InternalJobDetail | ClientJobDetail>;
  async view(job: JobRecord, audience: JobAudience): Promise<InternalJobDetail | ClientJobDetail> {
    const rights = await this.access.rightsFor(scopedJob(job), audience);
    return audience === 'internal'
      ? this.views.internalDetail(job, rights)
      : this.views.clientDetail(job, rights);
  }
}
