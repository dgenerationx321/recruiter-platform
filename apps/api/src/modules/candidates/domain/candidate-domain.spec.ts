import {
  contactClash,
  dateToMonth,
  dedupeKey,
  maskEmail,
  maskPhone,
  monthToDate,
} from './candidate-rules';

describe('candidate rules', () => {
  it('masks contact details but keeps them recognisable', () => {
    expect(maskEmail('riya.sharma@example.com')).toBe('r•••@example.com');
    expect(maskEmail(null)).toBeNull();
    expect(maskPhone('+919876543210')).toBe('+91 98•••••210');
    expect(maskPhone('+14155550123')).toBe('+14•••123');
    expect(maskPhone(null)).toBeNull();
  });

  it('hashes name and date of birth into the same key regardless of word order', () => {
    const a = dedupeKey('Riya Sharma', '1994-02-11');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(dedupeKey('sharma riya', '1994-02-11')).toBe(a);
    expect(dedupeKey('Riya Sharma', '1994-02-12')).not.toBe(a);
    expect(dedupeKey('Riya Sharma', null)).toBeNull();
  });

  it('finds which contact another candidate already uses', () => {
    const holders = [
      { id: 'A', email: 'a@x.com', phone: '+919800000001' },
      { id: 'B', email: 'b@x.com', phone: '+919800000002' },
    ];
    expect(contactClash({ email: 'b@x.com' }, holders)).toEqual({
      field: 'email',
      candidateId: 'B',
    });
    expect(contactClash({ phone: '+919800000001' }, holders)).toEqual({
      field: 'phone',
      candidateId: 'A',
    });
    // Keeping your own email is not a clash.
    expect(contactClash({ email: 'a@x.com' }, holders, 'A')).toBeNull();
    expect(contactClash({ email: 'new@x.com' }, holders)).toBeNull();
  });

  it('stores months as the first day of the month', () => {
    expect(monthToDate('2021-04')?.toISOString()).toBe('2021-04-01T00:00:00.000Z');
    expect(dateToMonth(new Date('2021-04-01T00:00:00.000Z'))).toBe('2021-04');
    expect(monthToDate(null)).toBeNull();
  });
});
