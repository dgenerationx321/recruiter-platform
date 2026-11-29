import { htmlToText } from '@recruit/contracts';

/** What the index needs from a job; names are resolved before building the document. */
export interface JobSource {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: string;
  visibility: string;
  source: string;
  workMode: string;
  employmentType: string;
  priority: string;
  minExpMonths: number;
  maxExpMonths: number;
  minCtcPaise: bigint | null;
  maxCtcPaise: bigint | null;
  openings: number;
  closesAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
  client: { id: string; name: string };
  skills: { id: string; name: string; isMustHave: boolean; weight: number }[];
  locations: { id: string; name: string; state: string | null }[];
  assigneeIds: string[];
}

/**
 * The jobs_v1 document (docs/lld-schema.md §10.3). It keeps the client name even for
 * confidential jobs: the public job-board query must leave `client` out of what it returns.
 */
export function toJobDocument(job: JobSource) {
  return {
    id: job.id,
    slug: job.slug,
    title: job.title,
    description: htmlToText(job.description),
    status: job.status,
    visibility: job.visibility,
    source: job.source,
    workMode: job.workMode,
    employmentType: job.employmentType,
    priority: job.priority,
    minExpMonths: job.minExpMonths,
    maxExpMonths: job.maxExpMonths,
    minCtcPaise: job.minCtcPaise === null ? null : Number(job.minCtcPaise),
    maxCtcPaise: job.maxCtcPaise === null ? null : Number(job.maxCtcPaise),
    openings: job.openings,
    client: job.client,
    skills: job.skills.map((s) => s.name),
    skillIds: job.skills.map((s) => s.id),
    mustHaveSkills: job.skills.filter((s) => s.isMustHave).map((s) => s.name),
    locations: job.locations.map((l) => l.name),
    locationIds: job.locations.map((l) => l.id),
    states: [...new Set(job.locations.map((l) => l.state).filter((s): s is string => Boolean(s)))],
    assigneeIds: job.assigneeIds,
    closesAt: job.closesAt?.toISOString() ?? null,
    publishedAt: job.publishedAt?.toISOString() ?? null,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

export type JobDocument = ReturnType<typeof toJobDocument>;
