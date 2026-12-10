import { Injectable } from '@nestjs/common';
import type {
  EmploymentType,
  JobStatus,
  JobVisibility,
  PermissionCode,
  QuestionType,
  WorkMode,
} from '@recruit/contracts';
import { MasterRefs } from '../../masters';
import { ClientDirectory } from '../../organizations';
import { JobErrors } from '../domain/job-errors';
import { jobInScope, type ScopedJob } from '../domain/job-policy';
import { JobsRepository } from '../infra/jobs.repository';
import { JobAccess } from './job-access.service';

export interface GateQuestion {
  id: string;
  prompt: string;
  type: QuestionType;
  options: string[];
  isRequired: boolean;
  isKnockout: boolean;
  expectedAnswer: string | null;
}

/** A job as the applications module needs it. */
export interface JobMatchProfile {
  id: string;
  title: string;
  text: string;
  minExpMonths: number | null;
  maxExpMonths: number | null;
  skills: { id: string; name: string; mustHave: boolean }[];
  locationIds: string[];
  locationNames: string[];
}

export interface GateJob {
  id: string;
  /** The tenant org that owns the job. */
  orgId: string;
  title: string;
  slug: string;
  status: JobStatus;
  visibility: JobVisibility;
  clientOrgId: string;
  clientName: string;
  /** Shown to the public as this, or null for a confidential job. */
  publicCompany: string | null;
  /** Live or on hold: applications can still move. */
  open: boolean;
  /** On the public board: candidates can apply. */
  onBoard: boolean;
  locations: string[];
  workMode: WorkMode;
  employmentType: EmploymentType;
  questions: GateQuestion[];
  scoped: ScopedJob;
}

type GateRow = Awaited<ReturnType<JobsRepository['listForGate']>>[number];

/**
 * The jobs module's door for other modules: which jobs an actor reaches for a permission, and
 * whether a job takes applications. Callers never read job tables themselves.
 */
@Injectable()
export class JobGate {
  constructor(
    private readonly repository: JobsRepository,
    private readonly access: JobAccess,
    private readonly clients: ClientDirectory,
    private readonly masters: MasterRefs,
  ) {}

  /** A job the internal actor reaches with `code`; "not found" otherwise, so ids do not leak. */
  async forInternal(jobId: string, code: PermissionCode): Promise<GateJob> {
    this.access.actor('internal');
    const [job] = await this.load([jobId]);
    if (!job || !(await this.allows(job, code))) throw JobErrors.notFound();
    return job;
  }

  /** Does the signed-in actor hold `code` for this job? */
  async allows(job: GateJob, code: PermissionCode): Promise<boolean> {
    return jobInScope(await this.access.scopeFor(code), job.scoped);
  }

  /**
   * Jobs the signed-in actor reaches with `code`, for reports and dashboards: 'all', or the ids.
   * An empty list means none.
   */
  async idsFor(code: PermissionCode): Promise<'all' | string[]> {
    const scope = await this.access.scopeFor(code);
    if (!scope) return [];
    if (scope.kind === 'all') return 'all';
    return this.repository.idsInScope(await this.clients.platformOrgId(), scope);
  }

  /**
   * What a job asks for, for matching candidates to it (FR-REC-06): skills (must-have first),
   * the experience band, locations and the description as plain text.
   */
  async matchProfile(job: GateJob): Promise<JobMatchProfile> {
    const row = await this.repository.matchProfile(await this.access.tenantId(), job.id);
    if (!row) throw JobErrors.notFound();
    return {
      id: row.id,
      title: row.title,
      text: row.description
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 2_000),
      minExpMonths: row.minExpMonths,
      maxExpMonths: row.maxExpMonths,
      skills: row.skills.map((s) => ({
        id: s.skillId.toString(),
        name: s.skill.name,
        mustHave: s.isMustHave,
      })),
      locationIds: row.locations.map((l) => l.locationId.toString()),
      locationNames: job.locations,
    };
  }

  /** A job candidates can apply to now; "not found" once it is off the board. */
  async forApplying(jobId: string): Promise<GateJob> {
    const [job] = await this.load([jobId]);
    if (!job?.onBoard) throw JobErrors.notFound();
    return job;
  }

  async many(ids: string[]): Promise<Map<string, GateJob>> {
    const jobs = await this.load([...new Set(ids)]);
    return new Map(jobs.map((j) => [j.id, j]));
  }

  private async load(ids: string[]): Promise<GateJob[]> {
    const orgId = await this.access.tenantId();
    const rows = await this.repository.listForGate(orgId, ids);
    const [clients, places] = await Promise.all([
      this.clients.findMany(rows.map((r) => r.clientOrgId)),
      this.masters.resolve(
        'locations',
        rows.flatMap((r) => r.locations.map((l) => l.locationId)),
      ),
    ]);
    const now = new Date();
    return rows.map((row) => this.toGate(row, clients.get(row.clientOrgId)?.name, places, now));
  }

  private toGate(
    row: GateRow,
    clientName: string | undefined,
    places: Map<string, { name: string }>,
    now: Date,
  ): GateJob {
    const status = row.status as JobStatus;
    const visibility = row.visibility as JobVisibility;
    const name = clientName ?? 'Unknown client';
    return {
      id: row.id,
      orgId: row.orgId,
      title: row.title,
      slug: row.slug,
      status,
      visibility,
      clientOrgId: row.clientOrgId,
      clientName: name,
      publicCompany: visibility === 'public' ? name : null,
      open: status === 'live' || status === 'on_hold',
      // The same rule as boardWhere in the repository.
      onBoard:
        status === 'live' &&
        visibility !== 'internal' &&
        row.publishedAt !== null &&
        (row.closesAt === null || row.closesAt > now),
      locations: row.locations.flatMap((l) => {
        const place = places.get(l.locationId.toString());
        return place ? [place.name] : [];
      }),
      workMode: row.workMode as WorkMode,
      employmentType: row.employmentType as EmploymentType,
      questions: row.questions.map((q) => ({
        id: q.id.toString(),
        prompt: q.prompt,
        type: q.type as QuestionType,
        options: Array.isArray(q.options)
          ? q.options.filter((o): o is string => typeof o === 'string')
          : [],
        isRequired: q.isRequired,
        isKnockout: q.isKnockout,
        expectedAnswer: q.expectedAnswer,
      })),
      scoped: {
        clientOrgId: row.clientOrgId,
        createdBy: row.createdBy,
        assigneeIds: row.assignments.map((a) => a.userId),
      },
    };
  }
}
