import { Injectable } from '@nestjs/common';
import {
  type AssignmentRole,
  type ClientJobDetail,
  type ClientJobListItem,
  clientJobStatus,
  type EmploymentType,
  type InternalJobDetail,
  type InternalJobListItem,
  type JobAction,
  type JobAssignmentItem,
  type JobHistoryItem,
  type JobPriority,
  type JobSource,
  type JobStatus,
  type JobVisibility,
  type PersonRef,
  type QuestionType,
  type ScreeningQuestionItem,
  type WorkMode,
} from '@recruit/contracts';
import { type DirectoryUser, UserDirectory } from '../../auth';
import { type MasterRef, MasterRefs } from '../../masters';
import { ClientDirectory, type ClientRef } from '../../organizations';
import { type JobRights, permissionsFor } from '../domain/job-policy';
import type { JobListRecord, JobRecord } from '../infra/jobs.repository';

interface Lookups {
  clients: Map<string, ClientRef>;
  people: Map<string, DirectoryUser>;
  locations: Map<string, MasterRef>;
  skills: Map<string, MasterRef>;
  reasons: Map<string, MasterRef>;
}

const iso = (date: Date | null) => date?.toISOString() ?? null;
const paise = (value: bigint | null) => (value === null ? null : Number(value));

function person(people: Map<string, DirectoryUser>, id: string | null): PersonRef | null {
  const user = id ? people.get(id) : undefined;
  return user ? { id: user.id, fullName: user.fullName, email: user.email } : null;
}

function reasonRef(reasons: Map<string, MasterRef>, id: bigint | null) {
  const reason = id ? reasons.get(id.toString()) : undefined;
  return reason ? { id: reason.id, name: reason.name } : null;
}

/** The stored expected answer: choice questions keep a JSON array of accepted options. */
function expectedAnswer(type: string, raw: string | null): string | string[] | null {
  if (raw === null || type !== 'choice') return raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : null;
  } catch {
    return null;
  }
}

/** Builds API responses from job rows, resolving names in a few batched lookups. */
@Injectable()
export class JobViews {
  constructor(
    private readonly clients: ClientDirectory,
    private readonly directory: UserDirectory,
    private readonly masters: MasterRefs,
  ) {}

  async internalList(rows: JobListRecord[]): Promise<InternalJobListItem[]> {
    const lookups = await this.lookups(rows);
    return rows.map((row) => this.internalItem(row, lookups));
  }

  async clientList(rows: JobListRecord[]): Promise<ClientJobListItem[]> {
    const lookups = await this.lookups(rows);
    return rows.map((row) => ({
      ...this.base(row, lookups),
      status: clientJobStatus(row.status as JobStatus),
    }));
  }

  async internalDetail(row: JobRecord, rights: JobRights): Promise<InternalJobDetail> {
    const lookups = await this.lookups([row]);
    return {
      ...this.internalItem(row, lookups),
      ...this.extras(row, rights, lookups),
      approvedBy: person(lookups.people, row.approvedBy),
    };
  }

  async clientDetail(row: JobRecord, rights: JobRights): Promise<ClientJobDetail> {
    const lookups = await this.lookups([row]);
    return {
      ...this.base(row, lookups),
      status: clientJobStatus(row.status as JobStatus),
      ...this.extras(row, rights, lookups),
    };
  }

  private async lookups(rows: (JobListRecord | JobRecord)[]): Promise<Lookups> {
    const peopleIds = new Set<string>();
    const reasonIds: bigint[] = [];
    for (const row of rows) {
      if (row.createdBy) peopleIds.add(row.createdBy);
      if (row.approvedBy) peopleIds.add(row.approvedBy);
      for (const a of row.assignments) peopleIds.add(a.userId);
      if (row.closeReasonId) reasonIds.push(row.closeReasonId);
      if ('history' in row) {
        for (const h of row.history) {
          if (h.actorId) peopleIds.add(h.actorId);
          if (h.reasonCodeId) reasonIds.push(h.reasonCodeId);
        }
      }
    }
    const [clients, people, locations, skills, reasons] = await Promise.all([
      this.clients.findMany(rows.map((row) => row.clientOrgId)),
      this.directory.findMany([...peopleIds]),
      this.masters.resolve(
        'locations',
        rows.flatMap((row) => row.locations.map((l) => l.locationId)),
      ),
      this.masters.resolve(
        'skills',
        rows.flatMap((row) => row.skills.map((s) => s.skillId)),
      ),
      this.masters.resolve('reason-codes', reasonIds),
    ]);
    return { clients, people, locations, skills, reasons };
  }

  private base(row: JobListRecord, { clients, locations }: Lookups) {
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      source: row.source as JobSource,
      client: { id: row.clientOrgId, name: clients.get(row.clientOrgId)?.name ?? 'Unknown client' },
      workMode: row.workMode as WorkMode,
      employmentType: row.employmentType as EmploymentType,
      openings: row.openings,
      minExpMonths: row.minExpMonths,
      maxExpMonths: row.maxExpMonths,
      minCtcPaise: paise(row.minCtcPaise),
      maxCtcPaise: paise(row.maxCtcPaise),
      locations: row.locations.flatMap((link) => {
        const place = locations.get(link.locationId.toString());
        return place
          ? [{ id: place.id, name: place.name, ...(place.hint ? { hint: place.hint } : {}) }]
          : [];
      }),
      visibility: row.visibility as JobVisibility,
      closesAt: iso(row.closesAt),
      publishedAt: iso(row.publishedAt),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      version: row.version,
    };
  }

  private internalItem(row: JobListRecord, lookups: Lookups): InternalJobListItem {
    return {
      ...this.base(row, lookups),
      status: row.status as JobStatus,
      priority: row.priority as JobPriority,
      slaHours: row.slaHours,
      assignees: row.assignments.flatMap((a): JobAssignmentItem[] => {
        const user = person(lookups.people, a.userId);
        return user
          ? [{ user, role: a.role as AssignmentRole, assignedAt: a.assignedAt.toISOString() }]
          : [];
      }),
    };
  }

  private extras(row: JobRecord, rights: JobRights, lookups: Lookups) {
    const status = row.status as JobStatus;
    return {
      description: row.description,
      skills: row.skills.flatMap((link) => {
        const skill = lookups.skills.get(link.skillId.toString());
        return skill
          ? [{ id: skill.id, name: skill.name, isMustHave: link.isMustHave, weight: link.weight }]
          : [];
      }),
      questions: row.questions.map((q): ScreeningQuestionItem => ({
        id: q.id.toString(),
        prompt: q.prompt,
        type: q.type as QuestionType,
        options: Array.isArray(q.options)
          ? q.options.filter((o): o is string => typeof o === 'string')
          : [],
        isRequired: q.isRequired,
        isKnockout: q.isKnockout,
        expectedAnswer: expectedAnswer(q.type, q.expectedAnswer),
      })),
      createdBy: person(lookups.people, row.createdBy),
      submittedAt: iso(row.submittedAt),
      approvedAt: iso(row.approvedAt),
      closedAt: iso(row.closedAt),
      closeReason: reasonRef(lookups.reasons, row.closeReasonId),
      clonedFromId: row.clonedFromId,
      history: row.history.map((h): JobHistoryItem => ({
        id: h.id.toString(),
        action: h.action as JobAction | 'create' | 'clone',
        fromStatus: h.fromStatus as JobStatus | null,
        toStatus: h.toStatus as JobStatus,
        reason: reasonRef(lookups.reasons, h.reasonCodeId),
        note: h.note,
        actor: person(lookups.people, h.actorId),
        actorType: h.actorType as JobHistoryItem['actorType'],
        at: h.createdAt.toISOString(),
      })),
      can: permissionsFor({ status, createdBy: row.createdBy }, rights),
    };
  }
}

/** The audited view of a job: what people change, with references as ids. */
export function jobSnapshot(row: JobRecord) {
  return {
    title: row.title,
    status: row.status,
    clientOrgId: row.clientOrgId,
    minExpMonths: row.minExpMonths,
    maxExpMonths: row.maxExpMonths,
    minCtcPaise: paise(row.minCtcPaise),
    maxCtcPaise: paise(row.maxCtcPaise),
    openings: row.openings,
    workMode: row.workMode,
    employmentType: row.employmentType,
    visibility: row.visibility,
    priority: row.priority,
    slaHours: row.slaHours,
    closesAt: iso(row.closesAt),
    skills: row.skills.map((s) => `${s.skillId.toString()}${s.isMustHave ? '!' : ''}:${s.weight}`),
    locationIds: row.locations.map((l) => l.locationId.toString()),
    questions: row.questions.length,
    descriptionChars: row.description.length,
  };
}
