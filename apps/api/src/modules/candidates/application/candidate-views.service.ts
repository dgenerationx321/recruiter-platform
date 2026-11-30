import { Injectable } from '@nestjs/common';
import type {
  CandidateDocumentItem,
  CandidateListItem,
  CandidateProfile,
  CandidateSource,
  CandidateVisibility,
  InternalCandidateDetail,
  JobPlace,
  ParseStatus,
  PersonRef,
  WorkMode,
} from '@recruit/contracts';
import { WORK_MODES } from '@recruit/contracts';
import { UserDirectory } from '../../auth';
import { isDownloadable } from '../../files';
import { type MasterRef, MasterRefs } from '../../masters';
import { dateToDay, dateToMonth, maskEmail, maskPhone } from '../domain/candidate-rules';
import {
  type CandidateListRecord,
  type CandidateRecord,
  CandidatesRepository,
  type DocumentRecord,
} from '../infra/candidates.repository';

interface Lookups {
  skills: Map<string, MasterRef>;
  locations: Map<string, MasterRef>;
  qualifications: Map<string, MasterRef>;
}

const iso = (date: Date | null) => date?.toISOString() ?? null;
const paise = (value: bigint | null) => (value === null ? null : Number(value));

export function place(
  locations: Map<string, MasterRef>,
  id: bigint | string | null,
): JobPlace | null {
  const ref = id === null ? undefined : locations.get(id.toString());
  return ref ? { id: ref.id, name: ref.name, ...(ref.hint ? { hint: ref.hint } : {}) } : null;
}

export function workModes(value: unknown): WorkMode[] {
  return Array.isArray(value)
    ? value.filter((m): m is WorkMode => WORK_MODES.includes(m as WorkMode))
    : [];
}

export function documentItem(doc: DocumentRecord): CandidateDocumentItem {
  return {
    id: doc.id,
    fileName: doc.file.originalName,
    mime: doc.file.mime,
    size: doc.file.size,
    isPrimary: doc.isPrimary,
    parseStatus: doc.parseStatus as ParseStatus,
    parseError: doc.parseError,
    parsedAt: iso(doc.parsedAt),
    reviewedAt: iso(doc.reviewedAt),
    downloadable: isDownloadable(doc.file.scanStatus),
    uploadedAt: doc.createdAt.toISOString(),
  };
}

/** Builds API responses from candidate rows, resolving master names in batched lookups. */
@Injectable()
export class CandidateViews {
  constructor(
    private readonly masters: MasterRefs,
    private readonly directory: UserDirectory,
    private readonly repository: CandidatesRepository,
  ) {}

  async profile(row: CandidateRecord): Promise<CandidateProfile> {
    return { ...this.base(row, await this.lookups(row)), email: row.email, phone: row.phone };
  }

  async internal(
    row: CandidateRecord,
    rights: { edit: boolean; reveal: boolean },
  ): Promise<InternalCandidateDetail> {
    const [lookups, people, duplicates] = await Promise.all([
      this.lookups(row),
      this.directory.findMany(row.createdBy ? [row.createdBy] : []),
      this.repository.findNames(row.possibleDuplicateOfId ? [row.possibleDuplicateOfId] : []),
    ]);
    const creator = row.createdBy ? people.get(row.createdBy) : undefined;
    const duplicate = duplicates[0];
    return {
      ...this.base(row, lookups),
      source: row.source as CandidateSource,
      contact: {
        email: maskEmail(row.email),
        phone: maskPhone(row.phone),
        canReveal: rights.reveal && Boolean(row.email || row.phone),
      },
      possibleDuplicate: duplicate ? { id: duplicate.id, fullName: duplicate.fullName } : null,
      createdBy: creator
        ? ({ id: creator.id, fullName: creator.fullName, email: creator.email } satisfies PersonRef)
        : null,
      can: { edit: rights.edit },
    };
  }

  async list(rows: CandidateListRecord[]): Promise<CandidateListItem[]> {
    const [skills, locations] = await Promise.all([
      this.masters.resolve(
        'skills',
        rows.flatMap((r) => r.skills.map((s) => s.skillId)),
      ),
      this.masters.resolve(
        'locations',
        rows.flatMap((r) => (r.currentLocationId ? [r.currentLocationId] : [])),
      ),
    ]);
    return rows.map((row) => ({
      id: row.id,
      fullName: row.fullName,
      headline: row.headline,
      currentTitle: row.currentTitle,
      currentCompany: row.currentCompany,
      totalExpMonths: row.totalExpMonths,
      noticeDays: row.noticeDays,
      currentCtcPaise: paise(row.currentCtcPaise),
      expectedCtcPaise: paise(row.expectedCtcPaise),
      currentLocation: place(locations, row.currentLocationId),
      skills: row.skills.flatMap((s) => {
        const ref = skills.get(s.skillId.toString());
        return ref ? [ref.name] : [];
      }),
      profileScore: row.profileScore,
      source: row.source as CandidateSource,
      possibleDuplicateOfId: row.possibleDuplicateOfId,
      lastActiveAt: row.lastActiveAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  private async lookups(row: CandidateRecord): Promise<Lookups> {
    const [skills, locations, qualifications] = await Promise.all([
      this.masters.resolve(
        'skills',
        row.skills.map((s) => s.skillId),
      ),
      this.masters.resolve('locations', [
        ...(row.currentLocationId ? [row.currentLocationId] : []),
        ...row.preferredLocations.map((l) => l.locationId),
      ]),
      this.masters.resolve(
        'qualifications',
        row.educations.flatMap((e) => (e.qualificationId ? [e.qualificationId] : [])),
      ),
    ]);
    return { skills, locations, qualifications };
  }

  private base(row: CandidateRecord, { skills, locations, qualifications }: Lookups) {
    return {
      id: row.id,
      fullName: row.fullName,
      dob: dateToDay(row.dob),
      headline: row.headline,
      currentTitle: row.currentTitle,
      currentCompany: row.currentCompany,
      totalExpMonths: row.totalExpMonths,
      currentCtcPaise: paise(row.currentCtcPaise),
      expectedCtcPaise: paise(row.expectedCtcPaise),
      noticeDays: row.noticeDays,
      currentLocation: place(locations, row.currentLocationId),
      preferredLocations: row.preferredLocations.flatMap((l) => {
        const p = place(locations, l.locationId);
        return p ? [p] : [];
      }),
      workModes: workModes(row.workModes),
      summary: row.summary,
      skills: row.skills.flatMap((s) => {
        const ref = skills.get(s.skillId.toString());
        return ref ? [{ id: ref.id, name: ref.name, years: s.years }] : [];
      }),
      experiences: row.experiences.map((e) => ({
        id: e.id.toString(),
        title: e.title,
        company: e.company,
        startMonth: dateToMonth(e.startDate),
        endMonth: dateToMonth(e.endDate),
        isCurrent: e.isCurrent,
        description: e.description,
      })),
      educations: row.educations.map((e) => {
        const q = e.qualificationId ? qualifications.get(e.qualificationId.toString()) : undefined;
        return {
          id: e.id.toString(),
          qualification: q ? { id: q.id, name: q.name } : null,
          degree: e.degree,
          institution: e.institution,
          specialization: e.specialization,
          startYear: e.startYear,
          endYear: e.endYear,
          grade: e.grade,
        };
      }),
      visibility: row.visibility as CandidateVisibility,
      profileScore: row.profileScore,
      documents: row.documents.map(documentItem),
      lastActiveAt: iso(row.lastActiveAt),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      version: row.version,
    };
  }
}

/** The audited view of a profile: what people change, with PII reduced to "set or not". */
export function candidateSnapshot(row: CandidateRecord) {
  return {
    fullName: row.fullName,
    hasEmail: row.email !== null,
    hasPhone: row.phone !== null,
    hasDob: row.dob !== null,
    headline: row.headline,
    currentTitle: row.currentTitle,
    currentCompany: row.currentCompany,
    totalExpMonths: row.totalExpMonths,
    hasCtc: row.currentCtcPaise !== null || row.expectedCtcPaise !== null,
    noticeDays: row.noticeDays,
    currentLocationId: row.currentLocationId?.toString() ?? null,
    visibility: row.visibility,
    skills: row.skills.map((s) => s.skillId.toString()),
    experiences: row.experiences.length,
    educations: row.educations.length,
  };
}
