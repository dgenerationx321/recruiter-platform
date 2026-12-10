import { Injectable } from '@nestjs/common';
import type { ScoreBucket } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';

/**
 * What other modules may know or change about applications (screening today): where one sits,
 * which ones a job has, and its ranking score. Stage and status stay with the stage machine.
 */
@Injectable()
export class ApplicationDirectory {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
  ) {}

  async find(id: string) {
    const row = await this.repository.find(await this.access.tenantId(), id);
    return row
      ? {
          id: row.id,
          orgId: row.orgId,
          jobId: row.jobId,
          candidateId: row.candidateId,
          ownerRecruiterId: row.ownerRecruiterId,
          stage: row.stage,
          status: row.status,
        }
      : null;
  }

  /** A candidate's applications, newest first. */
  async ofCandidate(candidateId: string): Promise<{ id: string; jobId: string; status: string }[]> {
    const rows = await this.repository.db.application.findMany({
      where: { orgId: await this.access.tenantId(), candidateId },
      select: { id: true, jobId: true, status: true },
      orderBy: { appliedAt: 'desc' },
      take: 200,
    });
    return rows;
  }

  /** Of these applications, the ones on this job, with their candidate and status. */
  async onJob(
    jobId: string,
    ids: string[],
  ): Promise<{ id: string; candidateId: string; status: string }[]> {
    const rows = await this.repository.listByIds(await this.access.tenantId(), jobId, ids);
    return rows.map((r) => ({ id: r.id, candidateId: r.candidateId, status: r.status }));
  }

  /** Active or on-hold applications of a job; "unscored" leaves out those already ranked. */
  async openIds(jobId: string, scope: 'unscored' | 'all', limit: number): Promise<string[]> {
    const orgId = await this.access.tenantId();
    const rows = await this.repository.db.application.findMany({
      where: {
        orgId,
        jobId,
        status: { in: ['active', 'on_hold'] },
        ...(scope === 'unscored' ? { aiScore: null } : {}),
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: limit,
    });
    return rows.map((r) => r.id);
  }

  /** Sets the ranking score (an override); pass the caller's transaction. */
  async setRanking(id: string, score: number, bucket: ScoreBucket, db: DbClient): Promise<void> {
    await db.application.update({
      where: { id },
      data: { aiScore: score, aiBucket: bucket, version: { increment: 1 } },
    });
  }
}
