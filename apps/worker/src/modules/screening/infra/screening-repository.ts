import { Injectable } from '@nestjs/common';
import type { CriterionScore, RubricCriterion, RuleCheck, ScoreBucket } from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { OutboxWriter, PrismaService } from '../../../infra/infra.module';

export interface ScoreResult {
  rubricVersion: number;
  rubricScore: number;
  ruleScore: number;
  finalScore: number;
  bucket: ScoreBucket;
  breakdown: CriterionScore[];
  rules: RuleCheck[];
  summary: string;
  redFlags: string[];
  suggestedQuestions: string[];
  inputHash: string;
}

const json = (value: unknown) => value as Prisma.InputJsonValue;

/** What scoring reads (application, job, rubric, candidate) and writes (the screening). */
@Injectable()
export class ScreeningRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxWriter,
  ) {}

  async load(applicationId: string) {
    const app = await this.prisma.client.application.findUnique({
      where: { id: applicationId },
      include: {
        job: {
          include: {
            rubric: true,
            locations: { include: { location: { include: { parent: true } } } },
          },
        },
        candidate: {
          include: {
            skills: {
              orderBy: { position: 'asc' },
              include: { skill: { select: { name: true } } },
            },
            experiences: { orderBy: { position: 'asc' } },
            educations: { orderBy: { position: 'asc' } },
            currentLocation: { include: { parent: true } },
            preferredLocations: { include: { location: { include: { parent: true } } } },
            documents: {
              where: { deletedAt: null, isPrimary: true, docType: 'resume' },
              select: { textContent: true },
              take: 1,
            },
          },
        },
      },
    });
    if (!app) return null;
    const placeNames = (l: { name: string; parent: { name: string } | null } | null) =>
      l ? [l.name, ...(l.parent ? [l.parent.name] : [])] : [];
    const c = app.candidate;
    const rubric = app.job.rubric;
    return {
      id: app.id,
      orgId: app.orgId,
      jobId: app.jobId,
      stage: app.stage,
      status: app.status,
      knockoutFailed: app.knockoutFailed,
      rubric:
        rubric && rubric.status === 'locked'
          ? { version: rubric.version, criteria: rubric.criteria as unknown as RubricCriterion[] }
          : null,
      job: {
        minExpMonths: app.job.minExpMonths,
        maxExpMonths: app.job.maxExpMonths,
        workMode: app.job.workMode,
        places: app.job.locations.flatMap((l) => placeNames(l.location)),
      },
      candidate: {
        fullName: c.fullName,
        headline: c.headline,
        currentTitle: c.currentTitle,
        currentCompany: c.currentCompany,
        totalExpMonths: c.totalExpMonths,
        skills: c.skills.map((s) => s.skill.name),
        experiences: c.experiences.map((e) => ({
          title: e.title,
          company: e.company,
          startMonth: e.startDate?.toISOString().slice(0, 7) ?? null,
          endMonth: e.endDate?.toISOString().slice(0, 7) ?? null,
          isCurrent: e.isCurrent,
          description: e.description,
        })),
        educations: c.educations.map((e) => ({
          degree: e.degree,
          specialization: e.specialization,
          institution: e.institution,
          endYear: e.endYear,
        })),
        summary: c.summary,
        resumeText: c.documents[0]?.textContent ?? null,
        places: [
          ...placeNames(c.currentLocation),
          ...c.preferredLocations.flatMap((p) => placeNames(p.location)),
        ],
        openToRemote: c.workModes ? (c.workModes as unknown as string[]).includes('remote') : false,
      },
    };
  }

  /** Records a status without a score (no rubric yet, needs review, failed). */
  async markStatus(
    app: { id: string; orgId: string; jobId: string },
    status: 'no_rubric' | 'needs_review' | 'failed',
    error: string | null = null,
  ): Promise<void> {
    await this.prisma.client.aiScreening.upsert({
      where: { applicationId: app.id },
      create: { applicationId: app.id, orgId: app.orgId, jobId: app.jobId, status, error },
      update: { status, error, version: { increment: 1 } },
    });
  }

  /**
   * Stores a score. A person's override keeps ranking the application. A new application moves
   * from New to AI screened (a workflow stage this step owns), with a system history entry.
   */
  async saveScore(
    app: { id: string; orgId: string; jobId: string; stage: string; status: string },
    result: ScoreResult,
  ): Promise<{ advanced: boolean }> {
    return this.prisma.client.$transaction(async (tx) => {
      const data = {
        status: 'scored',
        rubricVersion: result.rubricVersion,
        rubricScore: result.rubricScore,
        ruleScore: result.ruleScore,
        finalScore: result.finalScore,
        breakdown: json(result.breakdown),
        rules: json(result.rules),
        summary: result.summary,
        redFlags: json(result.redFlags),
        suggestedQuestions: json(result.suggestedQuestions),
        inputHash: result.inputHash,
        error: null,
        scoredAt: new Date(),
      };
      const saved = await tx.aiScreening.upsert({
        where: { applicationId: app.id },
        create: { applicationId: app.id, orgId: app.orgId, jobId: app.jobId, ...data },
        update: { ...data, version: { increment: 1 } },
      });
      const overridden = saved.overrideScore !== null;
      const advance = app.stage === 'new' && app.status === 'active';
      await tx.application.update({
        where: { id: app.id },
        data: {
          ...(overridden ? {} : { aiScore: result.finalScore, aiBucket: result.bucket }),
          ...(advance ? { stage: 'ai_screened', lastStageChangeAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });
      if (advance) {
        await tx.applicationStageHistory.create({
          data: {
            applicationId: app.id,
            fromStage: 'new',
            toStage: 'ai_screened',
            fromStatus: 'active',
            toStatus: 'active',
            actorType: 'system',
          },
        });
        await this.outbox.enqueue(tx, {
          type: 'application.stage_changed',
          aggregateType: 'application',
          aggregateId: app.id,
          payload: {
            v: 1,
            applicationId: app.id,
            from: { stage: 'new', status: 'active' },
            to: { stage: 'ai_screened', status: 'active' },
          },
        });
      }
      await this.outbox.enqueue(tx, {
        type: 'screening.completed',
        aggregateType: 'application',
        aggregateId: app.id,
        payload: { v: 1, applicationId: app.id },
      });
      return { advanced: advance };
    });
  }
}
