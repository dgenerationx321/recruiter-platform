import {
  type CandidateSource,
  isSearchable,
  redactContacts,
  toCandidateDocument,
} from './candidate-document';

const source: CandidateSource = {
  id: '01JCANDIDATE0000000000000A',
  fullName: 'Riya Sharma',
  headline: 'Backend engineer',
  currentTitle: 'Senior Engineer',
  currentCompany: 'Acme',
  totalExpMonths: 72,
  currentCtcPaise: 18_00_000_00n,
  expectedCtcPaise: null,
  noticeDays: 30,
  workModes: ['hybrid', 42],
  summary: null,
  source: 'manual',
  visibility: 'recruiters',
  profileScore: 80,
  lastActiveAt: null,
  createdAt: new Date('2026-11-01T00:00:00Z'),
  updatedAt: new Date('2026-11-02T00:00:00Z'),
  version: 3,
  currentLocation: { id: '7', name: 'Pune', state: 'Maharashtra' },
  preferredLocations: [
    { id: '7', name: 'Pune', state: 'Maharashtra' },
    { id: '9', name: 'Bengaluru', state: 'Karnataka' },
  ],
  skills: [{ id: '1', name: 'Java' }],
  experiences: [
    { title: 'Senior Engineer', company: 'Acme' },
    { title: 'Engineer', company: 'Acme' },
  ],
  qualifications: ['B.Tech'],
  resumeText: 'Java developer',
};

describe('toCandidateDocument', () => {
  it('flattens names and locations and never carries contact details', () => {
    const doc = toCandidateDocument(source);
    expect(doc).toMatchObject({
      employers: ['Acme'],
      titles: ['Senior Engineer', 'Engineer'],
      currentCtcPaise: 1_800_000_00,
      workModes: ['hybrid'],
      skills: ['Java'],
      locationIds: ['7', '9'],
      states: ['Maharashtra', 'Karnataka'],
    });
    expect(Object.keys(doc)).not.toEqual(expect.arrayContaining(['email']));
    expect(Object.keys(doc)).not.toEqual(expect.arrayContaining(['phone']));
  });

  it('removes email addresses and phone numbers from the resume text', () => {
    expect(
      redactContacts('Riya | riya@x.com | +91 98765 43210 | 022-2345-6789 | 2019-2024 | 6 years'),
    ).toBe('Riya | [email] | [phone] | [phone] | 2019-2024 | 6 years');
  });

  it('keeps hidden profiles out of search', () => {
    expect(isSearchable(source)).toBe(true);
    expect(isSearchable({ ...source, visibility: 'hidden' })).toBe(false);
  });
});
