import { importHeaderMap, importRowProblem, ImportRowSchema } from './imports';
import { SearchCandidatesRequestSchema } from './search';

const row = (values: Record<string, string | number | null>) => ({
  fullName: null,
  email: null,
  phone: null,
  currentTitle: null,
  currentCompany: null,
  totalExpYears: null,
  currentCtcLakhs: null,
  expectedCtcLakhs: null,
  noticeDays: null,
  currentCity: null,
  skills: null,
  headline: null,
  ...values,
});

describe('ImportRowSchema', () => {
  it('normalises a spreadsheet row', () => {
    expect(
      ImportRowSchema.parse(
        row({
          fullName: '  Riya   Sharma ',
          email: 'RIYA@Example.com',
          phone: 9876543210,
          totalExpYears: '5.5',
          currentCtcLakhs: '18',
          noticeDays: 30,
          skills: 'Java, Kafka; Kafka\nDocker',
        }),
      ),
    ).toMatchObject({
      fullName: 'Riya Sharma',
      email: 'riya@example.com',
      phone: '+919876543210',
      totalExpMonths: 66,
      currentCtcPaise: 180_000_000,
      noticeDays: 30,
      skills: ['Java', 'Kafka', 'Docker'],
    });
  });

  it('explains what is wrong with a row', () => {
    const result = ImportRowSchema.safeParse(row({ email: 'nope', totalExpYears: 'five' }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(importRowProblem(result.error)).toBe(
        'Full name is required; Email is not valid; Experience must be a number from 0 to 60',
      );
    }
    expect(ImportRowSchema.safeParse(row({ fullName: 'Riya' })).success).toBe(false);
  });
});

describe('importHeaderMap', () => {
  it('matches headers loosely and ignores unknown ones', () => {
    const map = importHeaderMap(['FULL NAME *', 'e-mail', 'Email', 'Current CTC (Lakhs)', null]);
    expect([...map.entries()]).toEqual([
      [0, 'fullName'],
      [2, 'email'],
      [3, 'currentCtcLakhs'],
    ]);
  });
});

describe('SearchCandidatesRequestSchema', () => {
  it('fills defaults and checks ranges and paging depth', () => {
    expect(SearchCandidatesRequestSchema.parse({})).toMatchObject({
      keywords: '',
      skillMatch: 'all',
      sort: 'relevance',
      page: 1,
      pageSize: 20,
    });
    expect(
      SearchCandidatesRequestSchema.safeParse({ minExpYears: 8, maxExpYears: 3 }).success,
    ).toBe(false);
    expect(SearchCandidatesRequestSchema.safeParse({ page: 501, pageSize: 20 }).success).toBe(
      false,
    );
    expect(SearchCandidatesRequestSchema.safeParse({ activeWithinDays: 45 }).success).toBe(false);
  });
});
