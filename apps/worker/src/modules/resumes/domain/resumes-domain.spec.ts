import type { ParsedResume, StoredResumeParse } from '@recruit/contracts';
import { type FillTarget, fillEmptyFields } from './profile-fill';
import { normalizeText, textHash } from './resume-text';
import { rulesParse } from './rules-parser';
import { Vocabulary } from './vocabulary';

const skills = new Vocabulary([
  { id: '1', name: 'Java', aliases: [] },
  { id: '2', name: 'JavaScript', aliases: ['js', 'ecmascript'] },
  { id: '3', name: 'Node.js', aliases: ['nodejs'] },
  { id: '4', name: 'C++', aliases: ['cpp'] },
  { id: '5', name: 'Spring Boot', aliases: [] },
]);
const skillNames = new Map([
  ['1', 'Java'],
  ['2', 'JavaScript'],
  ['3', 'Node.js'],
  ['4', 'C++'],
  ['5', 'Spring Boot'],
]);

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

describe('normalizeText', () => {
  it('produces the same text, and hash, for differently spaced copies', () => {
    const a = normalizeText('Riya  Sharma\r\n\r\n\r\n​Java developer\n');
    const b = normalizeText('Riya Sharma\n\nJava developer');
    expect(a).toBe('Riya Sharma\n\nJava developer');
    expect(textHash(a)).toBe(textHash(b));
  });
});

describe('Vocabulary', () => {
  it('matches names and aliases loosely', () => {
    expect(skills.match('node js')).toBe('3');
    expect(skills.match('NodeJS')).toBe('3');
    expect(skills.match('ECMAScript')).toBe('2');
    expect(skills.match('c++')).toBe('4');
    expect(skills.match('Rust')).toBeNull();
  });

  it('finds whole terms only', () => {
    expect(skills.findIn('Worked with JavaScript and Spring  Boot')).toEqual(['2', '5']);
    expect(skills.findIn('Java, C++ and node.js')).toEqual(['1', '3', '4']);
  });
});

describe('rulesParse', () => {
  it('reads contact details, a name, experience and skills', () => {
    const text = [
      'RIYA SHARMA',
      'Senior Java Developer',
      'riya.sharma@example.com | +91 98765 43210 | Pune',
      'Summary',
      '6 years of professional experience building Spring Boot services in Java.',
    ].join('\n');
    expect(rulesParse(text, skills, skillNames)).toMatchObject({
      fullName: 'Riya Sharma',
      email: 'riya.sharma@example.com',
      phone: '+919876543210',
      totalExperienceMonths: 72,
      skills: [
        { name: 'Java', years: null },
        { name: 'Spring Boot', years: null },
      ],
    });
  });

  it('does not take a heading for a name', () => {
    expect(
      rulesParse('Curriculum Vitae\nContact details\n', skills, skillNames).fullName,
    ).toBeNull();
  });
});

describe('fillEmptyFields', () => {
  const target: FillTarget = {
    fullName: 'Riya Sharma',
    email: 'riya@example.com',
    phone: null,
    dob: null,
    headline: null,
    currentTitle: 'Engineer',
    currentCompany: null,
    totalExpMonths: null,
    currentCtcPaise: null,
    expectedCtcPaise: null,
    noticeDays: null,
    currentLocationId: null,
    summary: null,
    skillIds: ['1'],
    experiences: 1,
    educations: 0,
  };
  const parse: StoredResumeParse = {
    v: 1,
    resume: {
      ...emptyResume,
      fullName: 'R. Sharma',
      email: 'other@example.com',
      phone: '+919876543210',
      currentTitle: 'Senior Engineer',
      currentCompany: 'Acme',
      totalExperienceMonths: 72,
      currentCtcLakhs: 18,
      skills: [
        { name: 'Java', years: 6 },
        { name: 'Spring Boot', years: 4 },
        { name: 'Rust', years: null },
      ],
      experiences: [
        {
          title: 'Engineer',
          company: 'Acme',
          startMonth: '2019-01',
          endMonth: null,
          isCurrent: true,
          description: null,
        },
      ],
      educations: [
        {
          degree: 'B.Tech',
          institution: null,
          specialization: null,
          startYear: null,
          endYear: 2018,
          grade: null,
        },
      ],
    },
    skillMatches: [
      { name: 'Java', skillId: '1' },
      { name: 'Spring Boot', skillId: '5' },
      { name: 'Rust', skillId: null },
    ],
    currentLocationId: '42',
  };

  it('fills only what is empty and never overwrites typed values', () => {
    const patch = fillEmptyFields(target, parse);
    expect(patch.columns).toEqual({
      phone: '+919876543210',
      currentCompany: 'Acme',
      totalExpMonths: 72,
      currentCtcPaise: 18_00_000_00,
      currentLocationId: '42',
    });
    expect(patch.addSkills).toEqual([{ skillId: '5', years: 4 }]);
    // Work history exists already; education is empty, so it is filled.
    expect(patch.experiences).toBeNull();
    expect(patch.educations).toHaveLength(1);
  });
});
