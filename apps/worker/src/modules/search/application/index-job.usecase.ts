import { Injectable } from '@nestjs/common';
import { toJobDocument } from '../domain/job-document';
import { JobIndex } from '../infra/job-index';
import { JobSourceRepository } from '../infra/job-source.repository';

export type IndexResult = 'indexed' | 'stale' | 'removed';

/**
 * Brings one job's search document in line with MySQL. Every job event carries only the id, so
 * the document is always rebuilt from the current row; replays and out-of-order events are safe.
 */
@Injectable()
export class IndexJobUseCase {
  constructor(
    private readonly jobs: JobSourceRepository,
    private readonly index: JobIndex,
  ) {}

  async execute(jobId: string): Promise<IndexResult> {
    const job = await this.jobs.load(jobId);
    if (!job) {
      await this.index.remove(jobId);
      return 'removed';
    }
    return this.index.put(toJobDocument(job), job.version);
  }
}
