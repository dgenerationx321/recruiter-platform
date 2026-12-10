import { HttpStatus, Injectable } from '@nestjs/common';
import {
  alertLabel,
  CommonErrorCode,
  type JobAlert,
  type JobAlertCriteria,
  type JobAlertFrequency,
  type JobAlertRequest,
  JOB_SEEKER_LIMITS,
  newId,
  type PublicJobListItem,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { JobErrors } from '../domain/job-errors';
import { JobsRepository } from '../infra/jobs.repository';
import { JobBoard } from './job-board.service';
import { JobGate } from './job-gate.service';

const limit = (message: string) =>
  new AppError('LIMIT_REACHED', message, { status: HttpStatus.CONFLICT });

/** FR-CAN-17, FR-CAN-10: a candidate's saved jobs and job alerts. Their own only. */
@Injectable()
export class JobSeekerUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly board: JobBoard,
    private readonly gate: JobGate,
  ) {}

  async saved(): Promise<PublicJobListItem[]> {
    const rows = await this.repository.db.savedJob.findMany({
      where: { userId: this.userId() },
      orderBy: { createdAt: 'desc' },
      take: JOB_SEEKER_LIMITS.savedJobs,
    });
    return this.board.byIds(rows.map((r) => r.jobId));
  }

  async savedIds(): Promise<string[]> {
    const rows = await this.repository.db.savedJob.findMany({
      where: { userId: this.userId() },
      select: { jobId: true },
      take: JOB_SEEKER_LIMITS.savedJobs,
    });
    return rows.map((r) => r.jobId);
  }

  async save(jobId: string): Promise<void> {
    const userId = this.userId();
    // Only a job on the board can be saved.
    await this.gate.forApplying(jobId).catch(() => {
      throw JobErrors.notFound();
    });
    const count = await this.repository.db.savedJob.count({ where: { userId } });
    if (count >= JOB_SEEKER_LIMITS.savedJobs) {
      throw limit(`You can save up to ${JOB_SEEKER_LIMITS.savedJobs} jobs`);
    }
    await this.repository.db.savedJob.createMany({
      data: [{ userId, jobId }],
      skipDuplicates: true,
    });
  }

  async unsave(jobId: string): Promise<void> {
    await this.repository.db.savedJob.deleteMany({ where: { userId: this.userId(), jobId } });
  }

  async alerts(): Promise<JobAlert[]> {
    const rows = await this.repository.db.jobAlert.findMany({
      where: { userId: this.userId() },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => {
      const criteria = r.criteria as JobAlertCriteria;
      return {
        id: r.id,
        criteria,
        frequency: r.frequency as JobAlertFrequency,
        label: alertLabel(criteria),
        lastSentAt: r.lastSentAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      };
    });
  }

  async createAlert(input: JobAlertRequest): Promise<JobAlert[]> {
    const userId = this.userId();
    if (
      (await this.repository.db.jobAlert.count({ where: { userId } })) >= JOB_SEEKER_LIMITS.alerts
    ) {
      throw limit(`You can keep up to ${JOB_SEEKER_LIMITS.alerts} alerts`);
    }
    // The first email covers jobs posted from now on.
    await this.repository.db.jobAlert.create({
      data: {
        id: newId(),
        userId,
        criteria: input.criteria,
        frequency: input.frequency,
        lastSentAt: new Date(),
      },
    });
    return this.alerts();
  }

  async deleteAlert(id: string): Promise<JobAlert[]> {
    const { count } = await this.repository.db.jobAlert.deleteMany({
      where: { id, userId: this.userId() },
    });
    if (count === 0) {
      throw new AppError(CommonErrorCode.NOT_FOUND, 'Alert not found', {
        status: HttpStatus.NOT_FOUND,
      });
    }
    return this.alerts();
  }

  private userId(): string {
    const actor = RequestContext.requireActor();
    if (actor.userType !== 'candidate') {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'This is not available to you', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return actor.userId;
  }
}
