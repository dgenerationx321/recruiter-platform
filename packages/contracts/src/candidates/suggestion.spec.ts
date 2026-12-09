import { UpdateCandidateProfileRequestSchema } from './candidates';
import { defaultPicks, hasPicks, suggestionDiff, suggestionPatch } from './suggestion';

const java = { id: '11', name: 'Java', years: 5 };
const kafka = { id: '12', name: 'Kafka', years: null };
const pune = { id: '301', name: 'Pune', kind: 'city' as const };

const profile = {
  version: 3,
  fullName: 'Riya Sharma',
  dob: null,
  headline: 'Backend dev',
  currentTitle: null,
  currentCompany: null,
  totalExpMonths: null,
  noticeDays: 30,
  currentCtcPaise: null,
  expectedCtcPaise: null,
  currentLocation: null,
  summary: null,
  skills: [java],
  experiences: [],
  educations: [
    {
      id: '01EDU000000000000000000000',
      qualification: null,
      degree: 'B.Sc',
      institution: null,
      specialization: null,
      startYear: null,
      endYear: null,
      grade: null,
    },
  ],
};

const suggestion = {
  fullName: 'RIYA SHARMA',
  dob: null,
  headline: 'Java backend engineer',
  currentTitle: 'Senior Engineer',
  currentCompany: 'Acme',
  totalExpMonths: 60,
  noticeDays: 30,
  currentCtcPaise: null,
  expectedCtcPaise: null,
  currentLocation: pune,
  summary: '  ',
  skills: [java, kafka],
  unmatchedSkills: ['Basket weaving'],
  experiences: [
    {
      title: 'Senior Engineer',
      company: 'Acme',
      startMonth: '2021-04',
      endMonth: '2024-01',
      isCurrent: true,
      description: null,
    },
  ],
  educations: [
    {
      degree: 'B.Tech',
      institution: 'IIT Delhi',
      specialization: 'CSE',
      startYear: 2014,
      endYear: 2018,
      grade: null,
    },
  ],
};

describe('resume suggestions', () => {
  it('lists only what differs, and ticks what fills a gap', () => {
    const diff = suggestionDiff(profile, suggestion);
    expect(diff.fields).toEqual([
      { field: 'headline', fillsEmpty: false },
      { field: 'currentTitle', fillsEmpty: true },
      { field: 'currentCompany', fillsEmpty: true },
      { field: 'totalExpMonths', fillsEmpty: true },
      { field: 'currentLocation', fillsEmpty: true },
    ]);
    expect(diff.newSkills).toEqual([kafka]);
    expect(diff.experiences).toEqual({ count: 1, replacesCount: 0 });
    expect(diff.educations).toEqual({ count: 1, replacesCount: 1 });

    const picks = defaultPicks(diff);
    expect(picks).toEqual({
      fields: ['currentTitle', 'currentCompany', 'totalExpMonths', 'currentLocation'],
      skillIds: [kafka.id],
      experiences: true,
      educations: false,
    });
    expect(hasPicks(picks)).toBe(true);
    expect(hasPicks({ fields: [], skillIds: [], experiences: false, educations: false })).toBe(
      false,
    );
  });

  it('builds a valid update with only the ticked parts', () => {
    const patch = suggestionPatch(profile, suggestion, {
      fields: ['currentTitle', 'currentLocation'],
      skillIds: [kafka.id],
      experiences: true,
      educations: false,
    });
    expect(patch).toEqual({
      version: 3,
      currentTitle: 'Senior Engineer',
      currentLocationId: pune.id,
      skills: [
        { skillId: java.id, years: 5 },
        { skillId: kafka.id, years: null },
      ],
      experiences: [
        {
          title: 'Senior Engineer',
          company: 'Acme',
          startMonth: '2021-04',
          endMonth: null,
          isCurrent: true,
          description: null,
        },
      ],
    });
    expect(UpdateCandidateProfileRequestSchema.safeParse(patch).success).toBe(true);
  });
});
