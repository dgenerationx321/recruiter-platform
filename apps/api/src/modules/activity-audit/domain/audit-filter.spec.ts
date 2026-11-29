import { actionMatch, istDayRange } from './audit-filter';

describe('istDayRange', () => {
  it('maps inclusive IST days to a half-open UTC range', () => {
    const range = istDayRange('2026-11-01', '2026-11-02');
    expect(range.gte?.toISOString()).toBe('2026-10-31T18:30:00.000Z');
    expect(range.lt?.toISOString()).toBe('2026-11-02T18:30:00.000Z');
  });

  it('leaves open ends open', () => {
    expect(istDayRange()).toEqual({});
    expect(istDayRange(undefined, '2026-12-31').gte).toBeUndefined();
  });

  it('rolls over month and year ends', () => {
    expect(istDayRange(undefined, '2026-12-31').lt?.toISOString()).toBe('2026-12-31T18:30:00.000Z');
  });
});

describe('actionMatch', () => {
  it('matches the action itself or anything below it, not siblings sharing a prefix', () => {
    expect(actionMatch('auth.login')).toEqual({
      OR: [{ action: 'auth.login' }, { action: { startsWith: 'auth.login.' } }],
    });
  });
});
