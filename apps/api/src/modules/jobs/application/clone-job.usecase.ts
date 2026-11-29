import { Injectable } from '@nestjs/common';
import { type ClientJobDetail, type InternalJobDetail, newId } from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { MasterRefs } from '../../masters';
import { OutboxService } from '../../../infra/outbox.service';
import { jobSlug } from '../domain/job-content';
import { JobErrors } from '../domain/job-errors';
import { JobsRepository } from '../infra/jobs.repository';
import type { JobAudience } from './job-access.service';
import { JobInputs } from './job-inputs.service';
import { JobLoader } from './job-loader.service';
import { jobSnapshot } from './job-views.service';

/**
 * Copies a job into a new draft, e.g. to rehire for a closed role (docs/lld-api.md §11.1).
 * Deactivated skills and cities are left out; the deadline and assignments are not copied.
 */
@Injectable()
export class CloneJobUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly loader: JobLoader,
    private readonly inputs: JobInputs,
    private readonly masters: MasterRefs,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  execute(id: string, audience: 'internal'): Promise<InternalJobDetail>;
  execute(id: string, audience: 'client'): Promise<ClientJobDetail>;
  async execute(id: string, audience: JobAudience): Promise<InternalJobDetail | ClientJobDetail> {
    const { job: source, rights } = await this.loader.load(id, audience);
    if (!rights.create) throw JobErrors.forbidden('You cannot create jobs for this client');
    await this.inputs.client(source.clientOrgId);

    const [skills, locations] = await Promise.all([
      this.masters.resolve(
        'skills',
        source.skills.map((s) => s.skillId),
      ),
      this.masters.resolve(
        'locations',
        source.locations.map((l) => l.locationId),
      ),
    ]);
    const cloneId = newId();

    const clone = await this.repository.transaction(async (tx) => {
      await this.repository.create(
        {
          id: cloneId,
          orgId: source.orgId,
          clientOrgId: source.clientOrgId,
          source: audience,
          title: source.title,
          description: source.description,
          minExpMonths: source.minExpMonths,
          maxExpMonths: source.maxExpMonths,
          minCtcPaise: source.minCtcPaise,
          maxCtcPaise: source.maxCtcPaise,
          openings: source.openings,
          workMode: source.workMode,
          employmentType: source.employmentType,
          visibility: source.visibility,
          priority: source.priority,
          slaHours: source.slaHours,
          slug: jobSlug(source.title, cloneId),
          clonedFromId: source.id,
          createdBy: rights.userId,
          updatedBy: rights.userId,
        },
        {
          skills: source.skills
            .filter((s) => skills.get(s.skillId.toString())?.isActive)
            .map(({ skillId, isMustHave, weight }) => ({ skillId, isMustHave, weight })),
          locationIds: source.locations
            .filter((l) => locations.get(l.locationId.toString())?.isActive)
            .map((l) => l.locationId),
          questions: source.questions.map((q) => ({
            prompt: q.prompt,
            type: q.type,
            options: Array.isArray(q.options)
              ? q.options.filter((o): o is string => typeof o === 'string')
              : null,
            isRequired: q.isRequired,
            isKnockout: q.isKnockout,
            expectedAnswer: q.expectedAnswer,
          })),
        },
        tx,
      );
      await this.repository.addHistory(
        {
          jobId: cloneId,
          action: 'clone',
          fromStatus: null,
          toStatus: 'draft',
          note: `Copied from ${source.title}`,
          actorId: rights.userId,
          actorType: audience,
        },
        tx,
      );
      const created = await this.loader.reload(cloneId, tx);
      await this.audit.record(
        {
          action: 'jobs.job.cloned',
          entityType: 'job',
          entityId: cloneId,
          after: { ...jobSnapshot(created), clonedFromId: source.id },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'job.updated',
        aggregateType: 'job',
        aggregateId: cloneId,
        payload: { v: 1, jobId: cloneId },
      });
      return created;
    });

    return this.loader.view(clone, audience);
  }
}
