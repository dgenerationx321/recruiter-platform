import { Injectable } from '@nestjs/common';
import type { ExportJobItem } from '@recruit/contracts';
import { ExportJobs } from '../../exports';
import { currentScope } from '../../iam';
import { JobGate } from '../../jobs';
import { ApplicationAccess } from './application-access.service';

/**
 * FR-PLT-07: a job's pipeline as a spreadsheet, for people who can read that pipeline. Contact
 * details go in only for people allowed to reveal them.
 */
@Injectable()
export class ExportPipelineUseCase {
  constructor(
    private readonly jobs: JobGate,
    private readonly access: ApplicationAccess,
    private readonly exports: ExportJobs,
  ) {}

  async execute(jobId: string): Promise<ExportJobItem> {
    const job = await this.jobs.forInternal(jobId, 'applications.application.read');
    const includeContact = Boolean(currentScope('candidates.contact.reveal'));
    return this.exports.start({
      orgId: await this.access.tenantId(),
      label: `Pipeline: ${job.title}`,
      params: { kind: 'pipeline', jobId: job.id, includeContact },
      totalRows: null,
      audit: { jobId: job.id, includeContact },
    });
  }
}
