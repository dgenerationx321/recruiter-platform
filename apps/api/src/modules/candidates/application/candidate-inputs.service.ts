import { Injectable } from '@nestjs/common';
import type {
  CandidateVisibility,
  MasterType,
  UpdateCandidateProfileRequest,
  WorkMode,
} from '@recruit/contracts';
import { MasterRefs } from '../../masters';
import { CandidateErrors } from '../domain/candidate-errors';
import { dayToDate, monthToDate } from '../domain/candidate-rules';
import type { CandidateLinks, CandidateRecord } from '../infra/candidates.repository';

/** The profile fields every audience may send (no version, no contact details). */
export type ProfilePatch = Omit<UpdateCandidateProfileRequest, 'version' | 'visibility'> & {
  visibility?: CandidateVisibility | undefined;
};

/** Scalar columns from a profile request; only the fields that were sent. */
export interface CandidateColumns {
  fullName?: string;
  dob?: Date | null;
  headline?: string | null;
  currentTitle?: string | null;
  currentCompany?: string | null;
  totalExpMonths?: number | null;
  currentCtcPaise?: bigint | null;
  expectedCtcPaise?: bigint | null;
  noticeDays?: number | null;
  currentLocationId?: bigint | null;
  workModes?: WorkMode[];
  summary?: string | null;
  visibility?: CandidateVisibility;
}

/**
 * Checks the master-data references in a profile request and turns it into columns and rows.
 * A deactivated skill or city may stay on a profile that already has it but cannot be newly
 * added.
 */
@Injectable()
export class CandidateInputs {
  constructor(private readonly masters: MasterRefs) {}

  async columns(patch: ProfilePatch, existing?: CandidateRecord): Promise<CandidateColumns> {
    const data: CandidateColumns = {};
    const set = <K extends keyof CandidateColumns>(key: K, value: CandidateColumns[K]) => {
      if (value !== undefined) data[key] = value;
    };
    set('fullName', patch.fullName);
    set('dob', patch.dob === undefined ? undefined : dayToDate(patch.dob));
    set('headline', patch.headline);
    set('currentTitle', patch.currentTitle);
    set('currentCompany', patch.currentCompany);
    set('totalExpMonths', patch.totalExpMonths);
    set('currentCtcPaise', bigintOrNull(patch.currentCtcPaise));
    set('expectedCtcPaise', bigintOrNull(patch.expectedCtcPaise));
    set('noticeDays', patch.noticeDays);
    set('summary', patch.summary);
    set('visibility', patch.visibility);
    if (patch.workModes !== undefined) data.workModes = patch.workModes;
    if (patch.currentLocationId !== undefined) {
      if (patch.currentLocationId !== null) {
        await this.check(
          'locations',
          'currentLocationId',
          [patch.currentLocationId],
          existing?.currentLocationId ? [existing.currentLocationId.toString()] : [],
        );
      }
      data.currentLocationId =
        patch.currentLocationId === null ? null : BigInt(patch.currentLocationId);
    }
    return data;
  }

  async links(patch: ProfilePatch, existing?: CandidateRecord): Promise<Partial<CandidateLinks>> {
    const links: Partial<CandidateLinks> = {};
    if (patch.skills) {
      await this.check(
        'skills',
        'skills',
        patch.skills.map((s) => s.skillId),
        existing?.skills.map((s) => s.skillId.toString()),
      );
      links.skills = patch.skills.map((s) => ({ skillId: BigInt(s.skillId), years: s.years }));
    }
    if (patch.preferredLocationIds) {
      await this.check(
        'locations',
        'preferredLocationIds',
        patch.preferredLocationIds,
        existing?.preferredLocations.map((l) => l.locationId.toString()),
      );
      links.preferredLocationIds = patch.preferredLocationIds.map(BigInt);
    }
    if (patch.experiences) {
      links.experiences = patch.experiences.map((e) => ({
        title: e.title,
        company: e.company,
        startDate: monthToDate(e.startMonth),
        endDate: e.isCurrent ? null : monthToDate(e.endMonth),
        isCurrent: e.isCurrent,
        description: e.description,
      }));
    }
    if (patch.educations) {
      const qualificationIds = patch.educations.flatMap((e) =>
        e.qualificationId ? [e.qualificationId] : [],
      );
      await this.check(
        'qualifications',
        'educations',
        qualificationIds,
        existing?.educations.flatMap((e) =>
          e.qualificationId ? [e.qualificationId.toString()] : [],
        ),
      );
      links.educations = patch.educations.map((e) => ({
        qualificationId: e.qualificationId ? BigInt(e.qualificationId) : null,
        degree: e.degree,
        institution: e.institution,
        specialization: e.specialization,
        startYear: e.startYear,
        endYear: e.endYear,
        grade: e.grade,
      }));
    }
    return links;
  }

  private async check(
    type: MasterType,
    field: string,
    ids: string[],
    already: string[] = [],
  ): Promise<void> {
    if (ids.length === 0) return;
    const found = await this.masters.resolve(type, ids);
    for (const id of ids) {
      const ref = found.get(id);
      if (!ref) throw CandidateErrors.invalidField(field, 'Choose from the list');
      if (!ref.isActive && !already.includes(id)) {
        throw CandidateErrors.invalidField(field, `${ref.name} is no longer available`);
      }
    }
  }
}

function bigintOrNull(value: number | null | undefined): bigint | null | undefined {
  if (value === undefined) return undefined;
  return value === null ? null : BigInt(value);
}
