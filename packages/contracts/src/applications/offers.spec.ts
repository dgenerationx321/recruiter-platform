import {
  addDays,
  istToday,
  MakeOfferRequestSchema,
  RecordJoiningRequestSchema,
  UpdateOfferRequestSchema,
} from './offers';

describe('offer contracts', () => {
  it('joining comes on or after the offer date', () => {
    const base = { offeredCtcLakhs: 24.5, offerDate: '2026-12-20' };
    expect(MakeOfferRequestSchema.safeParse(base).success).toBe(true);
    expect(
      MakeOfferRequestSchema.safeParse({ ...base, expectedJoiningDate: '2026-12-01' }).success,
    ).toBe(false);
    expect(MakeOfferRequestSchema.safeParse({ ...base, offeredCtcLakhs: 0 }).success).toBe(false);
  });

  it('declining and revoking need a reason; updating needs a change', () => {
    expect(UpdateOfferRequestSchema.safeParse({ action: 'decline', version: 1 }).success).toBe(
      false,
    );
    expect(
      UpdateOfferRequestSchema.safeParse({ action: 'decline', reasonId: '3', version: 1 }).success,
    ).toBe(true);
    expect(UpdateOfferRequestSchema.safeParse({ action: 'update', version: 1 }).success).toBe(
      false,
    );
    expect(UpdateOfferRequestSchema.safeParse({ action: 'accept', version: 1 }).success).toBe(true);
  });

  it('joined needs a date; did not join needs a reason', () => {
    expect(RecordJoiningRequestSchema.safeParse({ outcome: 'joined' }).success).toBe(false);
    expect(
      RecordJoiningRequestSchema.safeParse({ outcome: 'joined', joinedOn: '2027-01-04' }).success,
    ).toBe(true);
    expect(RecordJoiningRequestSchema.safeParse({ outcome: 'no_show' }).success).toBe(false);
  });

  it('adds days across months and years, and reads today in IST', () => {
    expect(addDays('2026-12-20', 90)).toBe('2027-03-20');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    // 20:00 UTC is already the next day in India.
    expect(istToday(new Date('2026-12-20T20:00:00.000Z'))).toBe('2026-12-21');
  });
});
