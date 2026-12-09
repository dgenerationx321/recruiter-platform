import { Injectable } from '@nestjs/common';
import {
  APPLICATION_STAGES,
  APPLICATION_STATUSES,
  type ApplicationCard,
  type ApplicationDetail,
  type ApplicationStatus,
  type ListApplicationsQuery,
  type Page,
  type PipelineSummary,
  STAGE_DEFINITIONS,
} from '@recruit/contracts';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationViews } from './application-views.service';

/** FR-REC-09: a job's pipeline (stage counts), its applications by status, and one application. */
@Injectable()
export class ReadPipelineUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly views: ApplicationViews,
  ) {}

  async summary(jobId: string): Promise<PipelineSummary> {
    const job = await this.jobs.forInternal(jobId, 'applications.application.read');
    const orgId = await this.access.tenantId();
    const [counts, rights] = await Promise.all([
      this.repository.counts(orgId, job.id),
      this.access.rights(job),
    ]);
    return {
      job: { id: job.id, title: job.title, status: job.status, clientName: job.clientName },
      stages: APPLICATION_STAGES.map((key) => {
        const def = STAGE_DEFINITIONS[key];
        return {
          key,
          name: def.name,
          category: def.category,
          entry: def.entry,
          count: counts.stages.get(key) ?? 0,
        };
      }),
      statuses: Object.fromEntries(
        APPLICATION_STATUSES.map((s) => [s, counts.statuses.get(s) ?? 0]),
      ) as Record<ApplicationStatus, number>,
      can: { tag: rights.tag && job.open, move: rights.move, skip: rights.skip },
    };
  }

  async list(jobId: string, query: ListApplicationsQuery): Promise<Page<ApplicationCard>> {
    const job = await this.jobs.forInternal(jobId, 'applications.application.read');
    const orgId = await this.access.tenantId();
    const rows = await this.repository.listForJob(orgId, job.id, query);
    const page = rows.slice(0, query.limit);
    return {
      items: await this.views.cards(page),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async detail(id: string): Promise<ApplicationDetail> {
    this.access.actor('internal');
    const orgId = await this.access.tenantId();
    const row = await this.repository.findDetail(orgId, id);
    if (!row) throw ApplicationErrors.notFound();
    const job = await this.jobs
      .forInternal(row.jobId, 'applications.application.read')
      .catch(() => {
        throw ApplicationErrors.notFound();
      });
    return this.views.detail(row, job, await this.access.rights(job));
  }
}
