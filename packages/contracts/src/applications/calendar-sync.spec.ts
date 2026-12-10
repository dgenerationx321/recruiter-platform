import { BusyQuerySchema, overlapsBusy } from './calendar-sync';

describe('calendar sync', () => {
  const busy = [{ start: '2026-12-20T05:00:00Z', end: '2026-12-20T06:00:00Z' }];

  it('spots a clash only when times overlap', () => {
    expect(overlapsBusy({ start: '2026-12-20T05:30:00Z', end: '2026-12-20T06:30:00Z' }, busy)).toBe(
      true,
    );
    expect(overlapsBusy({ start: '2026-12-20T06:00:00Z', end: '2026-12-20T07:00:00Z' }, busy)).toBe(
      false,
    );
  });

  it('reads a comma list of people and caps the window', () => {
    const id = '01JF0000000000000000000000';
    const ok = BusyQuerySchema.safeParse({
      userIds: `${id},${id}`,
      from: '2026-12-20T00:00:00Z',
      to: '2026-12-21T00:00:00Z',
    });
    expect(ok.success && ok.data.userIds).toEqual([id, id]);
    expect(
      BusyQuerySchema.safeParse({
        userIds: id,
        from: '2026-12-01T00:00:00Z',
        to: '2026-12-31T00:00:00Z',
      }).success,
    ).toBe(false);
  });
});
