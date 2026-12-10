import { Injectable } from '@nestjs/common';
import {
  type ExportParams,
  STAGE_NAMES_KEY,
  StageNamesSchema,
  stageNamesScope,
} from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/infra.module';
import type { CandidateRow, InvoiceRow, PipelineRow } from '../domain/export-sheets';

const CANDIDATE_SELECT = {
  id: true,
  fullName: true,
  headline: true,
  currentTitle: true,
  currentCompany: true,
  totalExpMonths: true,
  currentCtcPaise: true,
  expectedCtcPaise: true,
  noticeDays: true,
  email: true,
  phone: true,
  lastActiveAt: true,
  updatedAt: true,
  currentLocation: { select: { name: true } },
  skills: { select: { skill: { select: { name: true } } }, orderBy: { position: 'asc' } },
} satisfies Prisma.CandidateSelect;

type CandidateRecord = Prisma.CandidateGetPayload<{ select: typeof CANDIDATE_SELECT }>;

const toCandidate = (c: CandidateRecord): CandidateRow => ({
  fullName: c.fullName,
  headline: c.headline,
  currentTitle: c.currentTitle,
  currentCompany: c.currentCompany,
  totalExpMonths: c.totalExpMonths,
  location: c.currentLocation?.name ?? null,
  currentCtcPaise: c.currentCtcPaise,
  expectedCtcPaise: c.expectedCtcPaise,
  noticeDays: c.noticeDays,
  skills: c.skills.map((s) => s.skill.name),
  email: c.email,
  phone: c.phone,
  lastActiveAt: c.lastActiveAt,
  updatedAt: c.updatedAt,
});

/** Export jobs and the rows they read; read-only apart from the job itself. */
@Injectable()
export class ExportRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn);
  }

  load(id: string) {
    return this.prisma.client.exportJob.findUnique({ where: { id } });
  }

  start(id: string, totalRows: number): Promise<unknown> {
    return this.prisma.client.exportJob.update({
      where: { id },
      data: { status: 'running', startedAt: new Date(), totalRows, processedRows: 0 },
    });
  }

  progress(id: string, processedRows: number): Promise<unknown> {
    return this.prisma.client.exportJob.update({ where: { id }, data: { processedRows } });
  }

  complete(id: string, fileId: string, rows: number, db: DbClient): Promise<unknown> {
    return db.exportJob.update({
      where: { id },
      data: { status: 'completed', fileId, processedRows: rows, finishedAt: new Date() },
    });
  }

  fail(id: string, error: string): Promise<unknown> {
    return this.prisma.client.exportJob.updateMany({
      where: { id, status: { not: 'completed' } },
      data: { status: 'failed', error: error.slice(0, 500), finishedAt: new Date() },
    });
  }

  /** Candidates in the order given; erased or missing ones are left out. */
  async candidates(ids: string[]): Promise<CandidateRow[]> {
    const rows = await this.prisma.client.candidate.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: CANDIDATE_SELECT,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [toCandidate(row)] : [];
    });
  }

  pipelineCount(params: Extract<ExportParams, { kind: 'pipeline' }>): Promise<number> {
    return this.prisma.client.application.count({ where: { jobId: params.jobId } });
  }

  /** One page of a job's applications, oldest first, after the given id. */
  async pipeline(
    jobId: string,
    after: string | null,
    take: number,
  ): Promise<{ id: string; row: PipelineRow }[]> {
    const rows = await this.prisma.client.application.findMany({
      where: { jobId, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' },
      take,
      select: {
        id: true,
        stage: true,
        status: true,
        source: true,
        aiScore: true,
        appliedAt: true,
        lastStageChangeAt: true,
        ownerRecruiterId: true,
        candidate: { select: CANDIDATE_SELECT },
      },
    });
    const owners = await this.prisma.client.user.findMany({
      where: {
        id: {
          in: [...new Set(rows.flatMap((r) => (r.ownerRecruiterId ? [r.ownerRecruiterId] : [])))],
        },
      },
      select: { id: true, fullName: true },
    });
    const names = new Map(owners.map((o) => [o.id, o.fullName]));
    return rows.map((r) => ({
      id: r.id,
      row: {
        candidate: toCandidate(r.candidate),
        stage: r.stage,
        status: r.status,
        source: r.source,
        aiScore: r.aiScore,
        appliedAt: r.appliedAt,
        lastStageChangeAt: r.lastStageChangeAt,
        owner: r.ownerRecruiterId ? (names.get(r.ownerRecruiterId) ?? null) : null,
      },
    }));
  }

  /** The client's own stage names for this job (FR-ADM-06); empty when they use ours. */
  async stageNames(jobId: string): Promise<Partial<Record<string, string>>> {
    const job = await this.prisma.client.job.findUnique({
      where: { id: jobId },
      select: { clientOrgId: true },
    });
    if (!job) return {};
    const row = await this.prisma.client.setting.findUnique({
      where: { scope_key: { scope: stageNamesScope(job.clientOrgId), key: STAGE_NAMES_KEY } },
    });
    const parsed = StageNamesSchema.safeParse(row?.value ?? {});
    return parsed.success ? parsed.data : {};
  }

  private invoiceWhere(
    params: Extract<ExportParams, { kind: 'invoices' }>,
  ): Prisma.InvoiceWhereInput {
    return {
      ...(params.status ? { status: params.status } : {}),
      ...(params.clientOrgId ? { clientOrgId: params.clientOrgId } : {}),
    };
  }

  invoiceCount(params: Extract<ExportParams, { kind: 'invoices' }>): Promise<number> {
    return this.prisma.client.invoice.count({ where: this.invoiceWhere(params) });
  }

  /** Invoices newest first, with the client's name. */
  async invoices(
    params: Extract<ExportParams, { kind: 'invoices' }>,
    take: number,
  ): Promise<InvoiceRow[]> {
    const rows = await this.prisma.client.invoice.findMany({
      where: this.invoiceWhere(params),
      orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
      take,
    });
    const clients = await this.prisma.client.organization.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.clientOrgId))] } },
      select: { id: true, name: true },
    });
    const names = new Map(clients.map((c) => [c.id, c.name]));
    return rows.map((r) => ({
      invoiceNo: r.invoiceNo,
      clientName: names.get(r.clientOrgId) ?? 'Client',
      kind: r.kind,
      status: r.status,
      issueDate: r.issueDate,
      dueDate: r.dueDate,
      placeOfSupply: r.placeOfSupply,
      subtotalPaise: r.subtotalPaise,
      cgstPaise: r.cgstPaise,
      sgstPaise: r.sgstPaise,
      igstPaise: r.igstPaise,
      totalPaise: r.totalPaise,
      paidPaise: r.paidPaise,
      creditedPaise: r.creditedPaise,
    }));
  }
}
