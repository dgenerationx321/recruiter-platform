import { lastMonths } from './executive';

describe('lastMonths', () => {
  it('lists months oldest first across a year boundary', () => {
    expect(lastMonths('2027-02-10', 4)).toEqual([
      { month: '2026-11', label: 'Nov 2026' },
      { month: '2026-12', label: 'Dec 2026' },
      { month: '2027-01', label: 'Jan 2027' },
      { month: '2027-02', label: 'Feb 2027' },
    ]);
  });
});
