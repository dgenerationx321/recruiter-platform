import { Injectable } from '@nestjs/common';
import {
  APPLICATION_STAGES,
  APPLICATION_STATUSES,
  type ApplicationCard,
  type ApplicationDetail,
  type ApplicationStage,
  type ApplicationStatus,
  type ConsentStatus,
  OWNERSHIP_DAYS,
  type SubmitReadiness,
  type ListApplicationsQuery,
  type Page,
  type PipelineSummary,
  STAGE_DEFINITIONS,
} from '@recruit/contracts';
import { type GateJob, JobGate } from '../../jobs';
import { SettingsService } from '../../settings';
import { submitBlockers } from '../domain/submit-rules';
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
    private readonly settings: SettingsService,
  ) {}

  async summary(jobId: string): Promise<PipelineSummary> {
    const job = await this.jobs.forInternal(jobId, 'applications.application.read');
    const orgId = await this.access.tenantId();
    const [counts, rights, names] = await Promise.all([
      this.repository.counts(orgId, job.id),
      this.access.rights(job),
      // The client's own stage names (FR-ADM-06); keys and categories stay fixed.
      this.settings.getStageNames(job.clientOrgId),
    ]);
    return {
      job: { id: job.id, title: job.title, status: job.status, clientName: job.clientName },
      stages: APPLICATION_STAGES.map((key) => {
        const def = STAGE_DEFINITIONS[key];
        return {
          key,
          name: names[key] ?? def.name,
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
    const actor = this.access.actor('internal');
    const orgId = await this.access.tenantId();
    const row = await this.repository.findDetail(orgId, id);
    if (!row) throw ApplicationErrors.notFound();
    const job = await this.jobs
      .forInternal(row.jobId, 'applications.application.read')
      .catch(() => {
        throw ApplicationErrors.notFound();
      });
    const rights = await this.access.rights(job);
    return this.views.detail(
      row,
      job,
      rights,
      rights.submit ? await this.readiness(row, job, actor.userId) : null,
      actor.userId,
    );
  }

  /** Whether the application can go to the client now (FR-REC-13), and if not, why. */
  async readiness(
    row: {
      id: string;
      candidateId: string;
      clientOrgId: string;
      stage: string;
      status: string;
      ownerRecruiterId: string | null;
    },
    job: GateJob,
    actorId: string,
  ): Promise<SubmitReadiness> {
    const now = new Date();
    const [consent, ownership, recent] = await Promise.all([
      this.repository.latestConsent(row.id),
      this.repository.activeOwnership(row.candidateId, row.clientOrgId, now),
      this.repository.recentSubmission(
        row.candidateId,
        row.clientOrgId,
        new Date(now.getTime() - OWNERSHIP_DAYS * 86_400_000),
        row.id,
      ),
    ]);
    const owner = row.ownerRecruiterId ?? actorId;
    const blockers = submitBlockers({
      stage: row.stage as ApplicationStage,
      status: row.status as ApplicationStatus,
      jobOpen: job.open,
      consent: (consent?.status as ConsentStatus | undefined) ?? null,
      ownedByOther: ownership !== null && ownership.recruiterId !== owner,
      recentlySubmitted: recent !== null,
    });
    return { ready: blockers.length === 0, blockers };
  }
}
