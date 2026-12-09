import { Injectable } from '@nestjs/common';
import type {
  ApplicationDetail,
  BulkMoveRequest,
  BulkMoveResult,
  MoveApplicationRequest,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationMover } from './application-mover.service';
import { ReadPipelineUseCase } from './read-pipeline.usecase';

/** FR-REC-09: move one application, or many of one job (each succeeds or fails alone). */
@Injectable()
export class MoveApplicationUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly mover: ApplicationMover,
    private readonly read: ReadPipelineUseCase,
  ) {}

  async one(id: string, input: MoveApplicationRequest): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const orgId = await this.access.tenantId();
    const app = await this.repository.find(orgId, id);
    if (!app) throw ApplicationErrors.notFound();
    const job = await this.jobs
      .forInternal(app.jobId, 'applications.application.read')
      .catch(() => {
        throw ApplicationErrors.notFound();
      });
    const rights = await this.access.rights(job);
    await this.mover.move(app, job, input, { userId: actor.userId, type: 'internal', rights });
    return this.read.detail(id);
  }

  async many(jobId: string, input: BulkMoveRequest): Promise<BulkMoveResult> {
    const actor = this.access.actor('internal');
    const job = await this.jobs.forInternal(jobId, 'applications.application.read');
    const rights = await this.access.rights(job);
    const orgId = await this.access.tenantId();
    const rows = new Map(
      (await this.repository.listByIds(orgId, job.id, input.applicationIds)).map((r) => [r.id, r]),
    );
    const result: BulkMoveResult = { moved: [], failed: [] };
    for (const applicationId of input.applicationIds) {
      const app = rows.get(applicationId);
      if (!app) {
        result.failed.push({ applicationId, code: 'NOT_FOUND', message: 'Application not found' });
        continue;
      }
      try {
        await this.mover.move(
          app,
          job,
          {
            action: input.action,
            stage: input.stage,
            reasonId: input.reasonId,
            note: input.note,
            version: app.version,
          },
          { userId: actor.userId, type: 'internal', rights },
        );
        result.moved.push(applicationId);
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        result.failed.push({ applicationId, code: error.code, message: error.message });
      }
    }
    return result;
  }
}
