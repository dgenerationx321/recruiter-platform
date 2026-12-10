import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type PartnerJob,
  type PartnerListQuery,
  type PartnerPage,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { afterCursor, encodePartnerCursor } from '../../integrations';
import { MasterRefs } from '../../masters';
import { ClientDirectory } from '../../organizations';
import { boardWhere, JobsRepository } from '../infra/jobs.repository';

/**
 * FR-PLT-09: jobs for job boards and career sites, with a `jobs:read` key. Only jobs that were
 * ever on the public board, so partners also learn when one closes; confidential jobs keep
 * their client's name hidden, as on the board.
 */
@Injectable()
export class PartnerJobsUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly clients: ClientDirectory,
    private readonly masters: MasterRefs,
  ) {}

  async list(query: PartnerListQuery): Promise<PartnerPage<PartnerJob>> {
    const after = afterCursor(query);
    if (!after) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'The cursor is not valid', {
        status: HttpStatus.BAD_REQUEST,
        details: { issues: [{ path: 'cursor', message: 'Start again without a cursor' }] },
      });
    }
    const orgId = await this.clients.platformOrgId();
    const now = new Date();
    const rows = await this.repository.db.job.findMany({
      where: {
        orgId,
        deletedAt: null,
        visibility: { in: ['public', 'confidential'] },
        publishedAt: { not: null },
        ...after,
      },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      take: query.limit + 1,
      include: { locations: { orderBy: { position: 'asc' } } },
    });
    const page = rows.slice(0, query.limit);
    const onBoard = new Set(
      (
        await this.repository.db.job.findMany({
          where: { ...boardWhere(orgId, now), id: { in: page.map((r) => r.id) } },
          select: { id: true },
        })
      ).map((r) => r.id),
    );
    const [companies, places] = await Promise.all([
      this.clients.findMany([
        ...new Set(page.filter((r) => r.visibility === 'public').map((r) => r.clientOrgId)),
      ]),
      this.masters.resolve(
        'locations',
        page.flatMap((r) => r.locations.map((l) => l.locationId)),
      ),
    ]);
    const last = page.at(-1);
    return {
      items: page.map((r) => ({
        id: r.id,
        title: r.title,
        status: onBoard.has(r.id) ? 'live' : r.status === 'live' ? 'closed' : r.status,
        slug: onBoard.has(r.id) ? r.slug : null,
        company: r.visibility === 'public' ? (companies.get(r.clientOrgId)?.name ?? null) : null,
        locations: r.locations.flatMap((l) => {
          const place = places.get(l.locationId.toString());
          return place ? [place.name] : [];
        }),
        workMode: r.workMode,
        employmentType: r.employmentType,
        minExpMonths: r.minExpMonths,
        maxExpMonths: r.maxExpMonths,
        openings: r.openings,
        publishedAt: r.publishedAt?.toISOString() ?? null,
        updatedAt: r.updatedAt.toISOString(),
      })),
      nextCursor:
        rows.length > query.limit && last ? encodePartnerCursor(last.updatedAt, last.id) : null,
    };
  }
}
