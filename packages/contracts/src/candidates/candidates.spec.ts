import {
  cleanParsedResume,
  CreateCandidateRequestSchema,
  dedupeBasis,
  ExperienceInputSchema,
  lakhsToPaise,
  normalizeEmail,
  normalizePhone,
  type ParsedResume,
  profileScore,
  UpdateCandidateProfileRequestSchema,
} from './candidates';

const emptyResume: ParsedResume = {
  fullName: null,
  email: null,
  phone: null,
  dateOfBirth: null,
  headline: null,
  currentTitle: null,
  currentCompany: null,
  totalExperienceMonths: null,
  currentCtcLakhs: null,
  expectedCtcLakhs: null,
  noticePeriodDays: null,
  currentCity: null,
  summary: null,
  skills: [],
  experiences: [],
  educations: [],
};

describe('candidate identity', () => {
  it('normalises email and Indian mobile numbers', () => {
    expect(normalizeEmail('  Riya.Sharma@Example.COM ')).toBe('riya.sharma@example.com');
    expect(normalizeEmail('not-an-email')).toBeNull();
    expect(normalizePhone('98765 43210')).toBe('+919876543210');
    expect(normalizePhone('+91-98765-43210')).toBe('+919876543210');
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('')).toBeNull();
  });

  it('builds the same dedupe basis whatever the word order, case or punctuation', () => {
    expect(dedupeBasis('Riya Sharma', '1994-02-11')).toBe('riya sharma|1994-02-11');
    expect(dedupeBasis('SHARMA, Riya', '1994-02-11')).toBe('riya sharma|1994-02-11');
    expect(dedupeBasis('Riya Sharma', null)).toBeNull();
    expect(dedupeBasis(null, '1994-02-11')).toBeNull();
  });
});

describe('profileScore', () => {
  const empty = {
    fullName: null,
    hasContact: false,
    headline: null,
    currentTitle: null,
    totalExpMonths: null,
    experiences: 0,
    educations: 0,
    skills: 0,
    currentCtcPaise: null,
    expectedCtcPaise: null,
    noticeDays: null,
    currentLocationId: null,
    preferredLocations: 0,
    hasResume: false,
  };

  it('is 0 for an empty profile and 100 for a complete one', () => {
    expect(profileScore(empty)).toBe(0);
    expect(
      profileScore({
        fullName: 'Riya Sharma',
        hasContact: true,
        headline: 'Backend engineer',
        currentTitle: null,
        totalExpMonths: 60,
        experiences: 2,
        educations: 1,
        skills: 5,
        currentCtcPaise: 1n,
        expectedCtcPaise: 2n,
        noticeDays: 30,
        currentLocationId: 5n,
        preferredLocations: 0,
        hasResume: true,
      }),
    ).toBe(100);
  });

  it('needs three skills and both CTCs to count them', () => {
    expect(profileScore({ ...empty, skills: 2 })).toBe(0);
    expect(profileScore({ ...empty, skills: 3 })).toBe(15);
    expect(profileScore({ ...empty, currentCtcPaise: 10 })).toBe(0);
  });
});

describe('profile requests', () => {
  it('needs an email or phone to add a candidate, and normalises both', () => {
    expect(CreateCandidateRequestSchema.safeParse({ fullName: 'Riya Sharma' }).success).toBe(false);
    const ok = CreateCandidateRequestSchema.parse({
      fullName: 'Riya Sharma',
      email: 'RIYA@example.com',
      phone: '9876543210',
    });
    expect(ok).toMatchObject({ email: 'riya@example.com', phone: '+919876543210' });
    const bad = CreateCandidateRequestSchema.safeParse({ fullName: 'Riya', phone: '123' });
    expect(bad.success).toBe(false);
  });

  it('checks work history dates', () => {
    const base = { title: 'Engineer', company: 'Acme' };
    expect(
      ExperienceInputSchema.safeParse({ ...base, startMonth: '2022-05', endMonth: '2021-01' })
        .success,
    ).toBe(false);
    expect(
      ExperienceInputSchema.safeParse({ ...base, isCurrent: true, endMonth: '2024-01' }).success,
    ).toBe(false);
    expect(ExperienceInputSchema.safeParse({ ...base, startMonth: '2022-13' }).success).toBe(false);
    expect(ExperienceInputSchema.parse({ ...base, startMonth: '2022-05' })).toMatchObject({
      endMonth: null,
      isCurrent: false,
    });
  });

  it('rejects repeated skills and work modes on a profile update', () => {
    expect(
      UpdateCandidateProfileRequestSchema.safeParse({
        version: 1,
        skills: [{ skillId: '1' }, { skillId: '1' }],
      }).success,
    ).toBe(false);
    expect(
      UpdateCandidateProfileRequestSchema.safeParse({ version: 1, workModes: ['remote', 'remote'] })
        .success,
    ).toBe(false);
  });
});

describe('cleanParsedResume', () => {
  it('keeps well-formed values and drops malformed ones', () => {
    const clean = cleanParsedResume({
      ...emptyResume,
      fullName: '  Riya   Sharma ',
      email: 'RIYA@EXAMPLE.COM',
      phone: '98765 43210',
      dateOfBirth: '11/02/1994',
      totalExperienceMonths: -4,
      currentCtcLakhs: 18.456,
      expectedCtcLakhs: 0,
      noticePeriodDays: 900,
      skills: [
        { name: 'Java', years: 5 },
        { name: 'java', years: 2 },
        { name: ' ', years: null },
      ],
      experiences: [
        {
          title: 'Engineer',
          company: 'Acme',
          startMonth: '2020-04',
          endMonth: '2022-15',
          isCurrent: false,
          description: null,
        },
        {
          title: 'X',
          company: '',
          startMonth: null,
          endMonth: null,
          isCurrent: false,
          description: null,
        },
      ],
      educations: [
        {
          degree: 'B.Tech',
          institution: 'IIT',
          specialization: null,
          startYear: 1800,
          endYear: 2016,
          grade: null,
        },
      ],
    });
    expect(clean).toMatchObject({
      fullName: 'Riya Sharma',
      email: 'riya@example.com',
      phone: '+919876543210',
      dateOfBirth: null,
      totalExperienceMonths: null,
      currentCtcLakhs: 18.46,
      expectedCtcLakhs: null,
      noticePeriodDays: null,
      skills: [{ name: 'Java', years: 5 }],
      experiences: [{ title: 'Engineer', company: 'Acme', startMonth: '2020-04', endMonth: null }],
      educations: [{ degree: 'B.Tech', startYear: null, endYear: 2016 }],
    });
  });

  it('converts lakhs to paise', () => {
    expect(lakhsToPaise(18)).toBe(18_00_000_00);
    expect(lakhsToPaise(null)).toBeNull();
  });
});
