import { HttpStatus, Injectable } from '@nestjs/common';
import {
  APPLICATION_STAGES,
  type ApplicationStage,
  CommonErrorCode,
  type SubjectType,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { ApplicationDirectory } from '../../applications';
import { CandidateDirectory } from '../../candidates';
import { currentScope, PermissionService } from '../../iam';
import { JobGate } from '../../jobs';

export interface Subject {
  type: SubjectType;
  id: string;
  label: string;
  /** A path in the internal workspace. */
  href: string;
  /** The client a shared comment on it goes to; null for candidates. */
  clientOrgId: string | null;
  jobId: string | null;
}

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Not found', { status: HttpStatus.NOT_FOUND });

/**
 * What a task or comment is about, and whether the person may see it. Our team's access
 * follows each module's own rules (job scope for jobs and applications; the candidate database
 * permission for candidates). A client sees only its own jobs and their applications.
 */
@Injectable()
export class Subjects {
  constructor(
    private readonly jobs: JobGate,
    private readonly applications: ApplicationDirectory,
    private readonly candidates: CandidateDirectory,
    private readonly permissions: PermissionService,
  ) {}

  /**
   * Tasks and comments have no single route permission, so the guard does not load the actor's
   * permissions; the subject checks below need them.
   */
  async loadPermissions(): Promise<void> {
    const actor = RequestContext.requireActor();
    actor.permissions ??= await this.permissions.permissionsFor(actor.userId);
  }

  async forTeam(type: SubjectType, id: string): Promise<Subject> {
    await this.loadPermissions();
    if (type === 'job') {
      const job = await this.jobs.forInternal(id, 'jobs.job.read').catch(() => {
        throw notFound();
      });
      return {
        type,
        id,
        label: `${job.title} · ${job.clientName}`,
        href: `/jobs/${id}`,
        clientOrgId: job.clientOrgId,
        jobId: id,
      };
    }
    if (type === 'application') {
      const app = await this.applications.find(id);
      if (!app) throw notFound();
      const job = await this.jobs
        .forInternal(app.jobId, 'applications.application.read')
        .catch(() => {
          throw notFound();
        });
      const card = (await this.candidates.cards([app.candidateId])).get(app.candidateId);
      return {
        type,
        id,
        label: `${card?.fullName ?? 'Candidate'} · ${job.title}`,
        href: `/jobs/${job.id}/pipeline?open=${id}`,
        clientOrgId: job.clientOrgId,
        jobId: job.id,
      };
    }
    if (currentScope('candidates.candidate.read') === undefined) throw notFound();
    const card = (await this.candidates.cards([id])).get(id);
    if (!card) throw notFound();
    return {
      type,
      id,
      label: card.fullName ?? 'Candidate',
      href: `/candidates/${id}`,
      clientOrgId: null,
      jobId: null,
    };
  }

  /** A client user's own job, or an application on it that was submitted to them. */
  async forClient(type: SubjectType, id: string): Promise<Subject> {
    await this.loadPermissions();
    const { orgId } = RequestContext.requireActor();
    if (type === 'candidate' || !orgId) throw notFound();
    const app = type === 'application' ? await this.applications.find(id) : null;
    if (type === 'application' && !app) throw notFound();
    // Clients see an application only once it was submitted to them.
    if (
      app &&
      APPLICATION_STAGES.indexOf(app.stage as ApplicationStage) <
        APPLICATION_STAGES.indexOf('submitted')
    ) {
      throw notFound();
    }
    const jobId = app?.jobId ?? id;
    const job = (await this.jobs.many([jobId])).get(jobId);
    if (job?.clientOrgId !== orgId) throw notFound();
    return {
      type,
      id,
      label: job.title,
      href: app ? `/jobs/${job.id}/candidates` : `/jobs/${job.id}`,
      clientOrgId: job.clientOrgId,
      jobId: job.id,
    };
  }

  /** Labels for several subjects at once (task lists); unknown or hidden ones are left out. */
  async labels(refs: { type: SubjectType; id: string }[]): Promise<Map<string, Subject>> {
    const out = new Map<string, Subject>();
    for (const ref of refs) {
      const key = `${ref.type}:${ref.id}`;
      if (out.has(key)) continue;
      try {
        out.set(key, await this.forTeam(ref.type, ref.id));
      } catch {
        // Not visible to this person any more: shown without a link.
      }
    }
    return out;
  }
}
