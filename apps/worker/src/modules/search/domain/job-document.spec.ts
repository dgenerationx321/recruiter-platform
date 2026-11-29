import { type JobSource, toJobDocument } from './job-document';

const job: JobSource = {
  id: '01JD3V8Y7Q0000000000K2M9QX',
  slug: 'senior-java-developer-k2m9qx',
  title: 'Senior Java Developer',
  description: '<p>Build <strong>payment</strong> APIs.</p><ul><li>Java</li></ul>',
  status: 'live',
  visibility: 'confidential',
  source: 'client',
  workMode: 'hybrid',
  employmentType: 'full_time',
  priority: 'high',
  minExpMonths: 48,
  maxExpMonths: 96,
  minCtcPaise: 1_800_000_00n,
  maxCtcPaise: null,
  openings: 2,
  closesAt: null,
  publishedAt: new Date('2026-11-29T10:00:00Z'),
  createdAt: new Date('2026-11-28T10:00:00Z'),
  updatedAt: new Date('2026-11-29T10:00:00Z'),
  version: 4,
  client: { id: 'C1', name: 'Acme' },
  skills: [
    { id: '1', name: 'Java', isMustHave: true, weight: 5 },
    { id: '2', name: 'Kafka', isMustHave: false, weight: 2 },
  ],
  locations: [
    { id: '10', name: 'Pune', state: 'Maharashtra' },
    { id: '11', name: 'Mumbai', state: 'Maharashtra' },
    { id: '12', name: 'Karnataka', state: 'Karnataka' },
  ],
  assigneeIds: ['U1'],
};

describe('toJobDocument', () => {
  it('flattens names for search and keeps ids for filters', () => {
    expect(toJobDocument(job)).toMatchObject({
      description: 'Build payment APIs.\nJava',
      skills: ['Java', 'Kafka'],
      skillIds: ['1', '2'],
      mustHaveSkills: ['Java'],
      locations: ['Pune', 'Mumbai', 'Karnataka'],
      states: ['Maharashtra', 'Karnataka'],
      minCtcPaise: 180_000_000,
      maxCtcPaise: null,
      publishedAt: '2026-11-29T10:00:00.000Z',
      closesAt: null,
    });
  });
});
