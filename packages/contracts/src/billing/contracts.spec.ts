import { ContractRequestSchema, describeFee, placementFeePaise } from './contracts';

describe('client contracts', () => {
  it('computes the placement fee for each fee type', () => {
    const ctc = 12_00_000_00; // ₹12 lakh
    expect(
      placementFeePaise({ feeType: 'percent', feePercentBp: 833, feeAmountPaise: null }, ctc),
    ).toBe(99_96_000);
    expect(
      placementFeePaise({ feeType: 'fixed', feePercentBp: null, feeAmountPaise: 1_50_000_00 }, ctc),
    ).toBe(1_50_000_00);
    expect(
      placementFeePaise({ feeType: 'retainer', feePercentBp: null, feeAmountPaise: 1 }, ctc),
    ).toBe(0);
  });

  it('describes fees in words', () => {
    expect(describeFee({ feeType: 'percent', feePercentBp: 833, feeAmountPaise: null })).toBe(
      '8.33% of CTC',
    );
    expect(describeFee({ feeType: 'fixed', feePercentBp: null, feeAmountPaise: 1_50_000_00 })).toBe(
      '₹1,50,000 per hire',
    );
  });

  it('needs the amount that fits the fee type and a sane period', () => {
    const base = { validFrom: '2026-12-01' };
    expect(ContractRequestSchema.safeParse({ ...base, feeType: 'fixed' }).success).toBe(false);
    expect(
      ContractRequestSchema.safeParse({
        ...base,
        feeType: 'percent',
        feePercent: 8,
        validTo: '2026-11-01',
      }).success,
    ).toBe(false);
  });
});
