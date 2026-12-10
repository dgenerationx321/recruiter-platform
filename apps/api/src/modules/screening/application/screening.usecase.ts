import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ApplicationScreening,
  CommonErrorCode,
  type CriterionScore,
  type OverrideScoreRequest,
  type RuleCheck,
  scoreBucket,
  type ScreeningState,
  type ScreeningStatus,
  type ScreenJobResult,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { SettingsService } from '../../settings';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { ApplicationDirectory } from '../../applications';
import { UserDirectory } from '../../auth';
import { type GateJob, JobGate } from '../../jobs';
import { type ScreeningRow, ScreeningsRepository } from '../infra/screenings.repository';

/** Applications queued by one "Screen all"; larger jobs are screened in more clicks. */
const SCREEN_ALL_LIMIT = 500;

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Application not found', {
    status: HttpStatus.NOT_FOUND,
  });

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/**
 * FR-REC-10: the AI screening of an application (score, breakdown, evidence), re-running it,
 * screening a whole job, and a person's override with a reason (docs/prd.md §6.2 step 6).
 */
@Injectable()
export class ScreeningUseCase {
  constructor(
    private readonly repository: ScreeningsRepository,
    private readonly applications: ApplicationDirectory,
    private readonly jobs: JobGate,
    private readonly people: UserDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly settings: SettingsService,
  ) {}

  async get(applicationId: string): Promise<ScreeningState> {
    const { app, job } = await this.load(applicationId, 'screening.ai.read');
    const row = await this.repository.find(app.orgId, app.id);
    return {
      screening: row ? await this.view(row, await this.jobs.allows(job, 'screening.ai.run')) : null,
    };
  }

  async rerun(applicationId: string): Promise<ScreeningState> {
    const { app, job } = await this.load(applicationId, 'screening.ai.run');
    await this.queue([app.id], job);
    return this.get(applicationId);
  }

  async screenJob(jobId: string, scope: 'unscored' | 'all'): Promise<ScreenJobResult> {
    const job = await this.jobs.forInternal(jobId, 'screening.ai.run');
    const ids = await this.applications.openIds(job.id, scope, SCREEN_ALL_LIMIT);
    await this.queue(ids, job);
    return { queued: ids.length };
  }

  /** Called when a rubric is locked: everyone not yet ranked is scored against it. */
  async screenUnscored(job: GateJob): Promise<number> {
    const ids = await this.applications.openIds(job.id, 'unscored', SCREEN_ALL_LIMIT);
    await this.queue(ids, job);
    return ids.length;
  }

  async override(
    applicationId: string,
    input: OverrideScoreRequest,
  ): Promise<ApplicationScreening> {
    const { app, job } = await this.load(applicationId, 'screening.ai.run');
    const actor = RequestContext.requireActor();
    const row = await this.repository.find(app.orgId, app.id);
    if (!row) {
      throw new AppError('SCREENING_NOT_FOUND', 'This application has not been screened yet', {
        status: HttpStatus.CONFLICT,
      });
    }
    const thresholds = await this.settings.getAi();
    await this.repository.transaction(async (tx) => {
      await tx.aiScreening.update({
        where: { applicationId: app.id },
        data: {
          overrideScore: input.score,
          overrideReason: input.reason,
          overriddenBy: actor.userId,
          overriddenAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.applications.setRanking(
        app.id,
        input.score,
        scoreBucket(input.score, thresholds),
        tx,
      );
      // Overrides are kept to tune prompts later (docs/prd.md §6.2 step 6).
      await this.audit.record(
        {
          action: 'screening.score.overridden',
          entityType: 'application',
          entityId: app.id,
          orgId: app.orgId,
          before: { score: row.overrideScore ?? row.finalScore },
          after: { score: input.score, reason: input.reason },
        },
        tx,
      );
    });
    const saved = await this.repository.find(app.orgId, app.id);
    if (!saved) throw notFound();
    return this.view(saved, await this.jobs.allows(job, 'screening.ai.run'));
  }

  private async load(applicationId: string, code: 'screening.ai.read' | 'screening.ai.run') {
    const app = await this.applications.find(applicationId);
    if (!app) throw notFound();
    const job = await this.jobs.forInternal(app.jobId, code).catch(() => {
      throw notFound();
    });
    return { app, job };
  }

  private async queue(ids: string[], job: GateJob): Promise<void> {
    if (ids.length === 0) return;
    await this.repository.transaction(async (tx) => {
      await this.repository.markQueued(
        ids.map((applicationId) => ({ applicationId, orgId: job.orgId, jobId: job.id })),
        tx,
      );
      for (const applicationId of ids) {
        await this.outbox.enqueue(tx, {
          type: 'screening.requested',
          aggregateType: 'application',
          aggregateId: applicationId,
          payload: { v: 1, applicationId },
        });
      }
    });
  }

  private async view(row: ScreeningRow, run: boolean): Promise<ApplicationScreening> {
    const by = row.overriddenBy
      ? (await this.people.findMany([row.overriddenBy])).get(row.overriddenBy)
      : undefined;
    const score = row.overrideScore ?? row.finalScore;
    return {
      status: row.status as ScreeningStatus,
      score,
      bucket: score === null ? null : scoreBucket(score, await this.settings.getAi()),
      aiScore: row.finalScore,
      rubricScore: row.rubricScore,
      ruleScore: row.ruleScore,
      rubricVersion: row.rubricVersion,
      criteria: (row.breakdown as unknown as CriterionScore[] | null) ?? [],
      rules: (row.rules as unknown as RuleCheck[] | null) ?? [],
      summary: row.summary,
      redFlags: strings(row.redFlags),
      suggestedQuestions: strings(row.suggestedQuestions),
      override:
        row.overrideScore !== null && row.overriddenAt
          ? {
              score: row.overrideScore,
              reason: row.overrideReason ?? '',
              by: by ? { id: by.id, fullName: by.fullName, email: by.email } : null,
              at: row.overriddenAt.toISOString(),
            }
          : null,
      scoredAt: row.scoredAt?.toISOString() ?? null,
      can: {
        rerun: run,
        override: (run && row.finalScore !== null) || (run && row.status === 'needs_review'),
      },
    };
  }
}
