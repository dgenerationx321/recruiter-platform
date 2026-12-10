import { Injectable, Logger } from '@nestjs/common';
import { atsMatch, type ResumeHelpResult, ResumeRewriteSchema } from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { PrismaService } from '../../../infra/infra.module';
import { AiGateway } from '../../ai-gateway';
import {
  RESUME_HELP_PROMPT_VERSION,
  RESUME_HELP_SYSTEM_PROMPT,
  type ResumeProfile,
  type ResumeTarget,
  resumeHelpMessage,
  rulesResumeHelp,
} from '../domain/resume-help';

export type ResumeHelpOutcome = 'ready' | 'missing' | 'done';

/**
 * FR-CAN-12: counts the ATS match against the job, then has the model rewrite the summary and
 * work bullets (logged, schema-checked). Built-in suggestions stand in when AI is off or fails.
 */
@Injectable()
export class GenerateResumeHelpUseCase {
  private readonly logger = new Logger(GenerateResumeHelpUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiGateway,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  async execute(helpId: string): Promise<ResumeHelpOutcome> {
    const db = this.prisma.client;
    const help = await db.resumeHelp.findUnique({ where: { id: helpId } });
    if (!help) return 'missing';
    if (help.status !== 'pending') return 'done';
    const candidate = await db.candidate.findUnique({
      where: { id: help.candidateId },
      select: {
        headline: true,
        currentTitle: true,
        totalExpMonths: true,
        summary: true,
        experiences: {
          orderBy: { position: 'asc' },
          select: { title: true, company: true, description: true },
        },
        skills: { orderBy: { position: 'asc' }, select: { skill: { select: { name: true } } } },
        documents: {
          where: { isPrimary: true, deletedAt: null },
          select: { textContent: true },
          take: 1,
        },
      },
    });
    if (!candidate) {
      await db.resumeHelp.update({ where: { id: helpId }, data: { status: 'failed' } });
      return 'missing';
    }
    const profile: ResumeProfile = {
      headline: candidate.headline,
      currentTitle: candidate.currentTitle,
      totalExpMonths: candidate.totalExpMonths,
      summary: candidate.summary,
      skills: candidate.skills.map((s) => s.skill.name),
      experiences: candidate.experiences,
    };
    const job = help.jobId
      ? await db.job.findUnique({
          where: { id: help.jobId },
          select: {
            title: true,
            skills: {
              orderBy: { position: 'asc' },
              select: { isMustHave: true, skill: { select: { name: true } } },
            },
          },
        })
      : null;
    const target: ResumeTarget | null = job
      ? {
          title: job.title,
          skills: job.skills.map((s) => ({ name: s.skill.name, mustHave: s.isMustHave })),
        }
      : null;
    const text = [
      profile.summary,
      ...profile.experiences.map((e) => `${e.title} ${e.description ?? ''}`),
      candidate.documents[0]?.textContent,
    ]
      .filter(Boolean)
      .join('\n');
    const ats = target ? atsMatch(target.skills, text, profile.skills) : null;
    const fallback = () => rulesResumeHelp(profile, target, ats?.missingMustHave ?? []);

    let mode: 'ai' | 'rules' = 'rules';
    let rewrite = fallback();
    try {
      const out = await this.ai.structured({
        feature: 'resume_help',
        promptVersion: RESUME_HELP_PROMPT_VERSION,
        model: this.env.AI_RESUME_PARSE_MODEL,
        system: RESUME_HELP_SYSTEM_PROMPT,
        input: resumeHelpMessage(profile, target),
        schema: ResumeRewriteSchema,
        maxTokens: 1_500,
        entity: { type: 'resume_help', id: help.id },
        rules: fallback,
      });
      rewrite = out.output;
      mode = out.provider === 'anthropic' ? 'ai' : 'rules';
    } catch (error) {
      this.logger.warn({ helpId, err: error }, 'Resume help fell back to built-in suggestions');
    }
    const result: ResumeHelpResult = { ats, rewrite };
    await db.resumeHelp.update({
      where: { id: help.id },
      data: {
        status: 'ready',
        mode,
        result: result as unknown as Prisma.InputJsonObject,
        completedAt: new Date(),
      },
    });
    return 'ready';
  }
}
