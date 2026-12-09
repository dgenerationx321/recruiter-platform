import { Injectable } from '@nestjs/common';
import {
  type EmploymentType,
  htmlToText,
  type PublicJobDetail,
  type PublicJobListItem,
  type QuestionType,
  type WorkMode,
} from '@recruit/contracts';
import { type MasterRef, MasterRefs } from '../../masters';
import { ClientDirectory } from '../../organizations';
import type { BoardJobDetailRecord, BoardJobRecord } from '../infra/jobs.repository';

const SNIPPET_CHARS = 220;
const LIST_SKILLS = 6;

interface Lookups {
  companies: Map<string, string>;
  locations: Map<string, MasterRef>;
  skills: Map<string, MasterRef>;
}

/** "The first sentence or so…", cut at a word. */
export function snippet(html: string): string {
  const text = htmlToText(html).replace(/\s+/g, ' ').trim();
  if (text.length <= SNIPPET_CHARS) return text;
  const cut = text.slice(0, SNIPPET_CHARS);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '')}…`;
}

/**
 * Job-board responses. Only what a member of the public may see: no client for confidential
 * jobs, no internal fields, and screening questions without their knockout rules.
 */
@Injectable()
export class PublicJobViews {
  constructor(
    private readonly clients: ClientDirectory,
    private readonly masters: MasterRefs,
  ) {}

  async list(rows: BoardJobRecord[]): Promise<PublicJobListItem[]> {
    const lookups = await this.lookups(rows);
    return rows.map((row) => this.item(row, lookups, LIST_SKILLS));
  }

  async detail(row: BoardJobDetailRecord): Promise<PublicJobDetail> {
    const lookups = await this.lookups([row]);
    return {
      ...this.item(row, lookups),
      description: row.description,
      openings: row.openings,
      questions: row.questions.map((q) => ({
        id: q.id.toString(),
        prompt: q.prompt,
        type: q.type as QuestionType,
        options: Array.isArray(q.options)
          ? q.options.filter((o): o is string => typeof o === 'string')
          : [],
        isRequired: q.isRequired,
      })),
      places: row.locations.flatMap((link) => {
        const place = lookups.locations.get(link.locationId.toString());
        if (!place) return [];
        // A state-wide role is listed by its state.
        return place.kind === 'state'
          ? [{ city: '', state: place.name }]
          : [{ city: place.name, state: place.hint ?? null }];
      }),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async lookups(rows: BoardJobRecord[]): Promise<Lookups> {
    const visible = rows.filter((r) => r.visibility === 'public').map((r) => r.clientOrgId);
    const [clients, locations, skills] = await Promise.all([
      this.clients.findMany([...new Set(visible)]),
      this.masters.resolve(
        'locations',
        rows.flatMap((r) => r.locations.map((l) => l.locationId)),
      ),
      this.masters.resolve(
        'skills',
        rows.flatMap((r) => r.skills.map((s) => s.skillId)),
      ),
    ]);
    return {
      companies: new Map([...clients].map(([id, c]) => [id, c.name])),
      locations,
      skills,
    };
  }

  private item(row: BoardJobRecord, lookups: Lookups, skillLimit?: number): PublicJobListItem {
    const skills = row.skills.flatMap((s) => {
      const skill = lookups.skills.get(s.skillId.toString());
      return skill?.isActive ? [skill.name] : [];
    });
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      company:
        row.visibility === 'public' ? (lookups.companies.get(row.clientOrgId) ?? null) : null,
      workMode: row.workMode as WorkMode,
      employmentType: row.employmentType as EmploymentType,
      minExpMonths: row.minExpMonths,
      maxExpMonths: row.maxExpMonths,
      minCtcPaise: row.minCtcPaise === null ? null : Number(row.minCtcPaise),
      maxCtcPaise: row.maxCtcPaise === null ? null : Number(row.maxCtcPaise),
      locations: row.locations.flatMap((l) => {
        const place = lookups.locations.get(l.locationId.toString());
        return place ? [place.name] : [];
      }),
      skills: skillLimit === undefined ? skills : skills.slice(0, skillLimit),
      snippet: snippet(row.description),
      // On the board means published; boardWhere guarantees it.
      postedAt: (row.publishedAt ?? row.createdAt).toISOString(),
      closesAt: row.closesAt?.toISOString() ?? null,
    };
  }
}
