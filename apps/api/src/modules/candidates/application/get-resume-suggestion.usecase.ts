import { Injectable } from '@nestjs/common';
import { lakhsToPaise, type ResumeSuggestion, type StoredResumeParse } from '@recruit/contracts';
import { MasterRefs } from '../../masters';
import { CandidateErrors } from '../domain/candidate-errors';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { place } from './candidate-views.service';
import { MyCandidate } from './my-candidate.service';

function isStoredParse(value: unknown): value is StoredResumeParse {
  return typeof value === 'object' && value !== null && (value as { v?: unknown }).v === 1;
}

/**
 * FR-CAN-02: the details read from the candidate's resume, matched to master data, for them to
 * check before anything reaches their profile.
 */
@Injectable()
export class GetResumeSuggestionUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly mine: MyCandidate,
    private readonly masters: MasterRefs,
  ) {}

  async execute(documentId: string): Promise<ResumeSuggestion> {
    this.access.actor('candidate');
    const candidate = await this.mine.load();
    const doc = await this.repository.findDocument(candidate.id, documentId);
    if (!doc) throw CandidateErrors.documentNotFound();
    if (doc.parseStatus !== 'parsed' || !isStoredParse(doc.parsedData)) {
      throw CandidateErrors.notParsed();
    }
    const { resume, skillMatches, currentLocationId } = doc.parsedData;
    const matchedIds = skillMatches.flatMap((m) => (m.skillId ? [m.skillId] : []));
    const [skills, locations] = await Promise.all([
      this.masters.resolve('skills', matchedIds),
      this.masters.resolve('locations', currentLocationId ? [currentLocationId] : []),
    ]);
    const years = new Map(resume.skills.map((s) => [s.name.toLowerCase(), s.years]));

    return {
      documentId: doc.id,
      fullName: resume.fullName,
      dob: resume.dateOfBirth,
      headline: resume.headline,
      currentTitle: resume.currentTitle,
      currentCompany: resume.currentCompany,
      totalExpMonths: resume.totalExperienceMonths,
      currentCtcPaise: lakhsToPaise(resume.currentCtcLakhs),
      expectedCtcPaise: lakhsToPaise(resume.expectedCtcLakhs),
      noticeDays: resume.noticePeriodDays,
      currentLocation: place(locations, currentLocationId),
      summary: resume.summary,
      skills: skillMatches.flatMap((m) => {
        const ref = m.skillId ? skills.get(m.skillId) : undefined;
        return ref?.isActive
          ? [{ id: ref.id, name: ref.name, years: years.get(m.name.toLowerCase()) ?? null }]
          : [];
      }),
      unmatchedSkills: skillMatches.filter((m) => !m.skillId).map((m) => m.name),
      experiences: resume.experiences,
      educations: resume.educations,
    };
  }
}
