import { Injectable } from '@nestjs/common';
import type { JobSitemapEntry, PublicJobDetail } from '@recruit/contracts';
import { ClientDirectory } from '../../organizations';
import { JobErrors } from '../domain/job-errors';
import { JobsRepository } from '../infra/jobs.repository';
import { PublicJobViews } from './public-job-views.service';

/** FR-CAN-05: one job on the board, by its public URL key, and the board's sitemap. */
@Injectable()
export class GetPublicJobUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly clients: ClientDirectory,
    private readonly views: PublicJobViews,
  ) {}

  async execute(slug: string): Promise<PublicJobDetail> {
    const orgId = await this.clients.platformOrgId();
    const row = await this.repository.findBoardBySlug(orgId, slug, new Date());
    // Closed, internal or unpublished jobs look the same as missing ones.
    if (!row) throw JobErrors.notFound();
    return this.views.detail(row);
  }

  async sitemap(): Promise<JobSitemapEntry[]> {
    const orgId = await this.clients.platformOrgId();
    const rows = await this.repository.boardSitemap(orgId, new Date());
    return rows.map((r) => ({ slug: r.slug, updatedAt: r.updatedAt.toISOString() }));
  }
}
