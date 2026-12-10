import {
  ageingBucket,
  documentNumber,
  financialYear,
  formatPaise,
  gstSplit,
  invoiceTotals,
  overdueStage,
} from './invoices';

describe('invoices', () => {
  it('splits GST within a state and charges IGST across states', () => {
    expect(gstSplit(1_00_000_00, 'Karnataka', 'karnataka ')).toEqual({
      cgstPaise: 9_000_00,
      sgstPaise: 9_000_00,
      igstPaise: 0,
    });
    expect(gstSplit(1_00_000_00, 'Karnataka', 'Maharashtra')).toEqual({
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 18_000_00,
    });
    expect(gstSplit(100, 'Karnataka', null).igstPaise).toBe(18);
  });

  it('totals lines with tax', () => {
    expect(invoiceTotals([50_000_00, 25_000_00], 'Delhi', 'Delhi')).toEqual({
      subtotalPaise: 75_000_00,
      cgstPaise: 6_750_00,
      sgstPaise: 6_750_00,
      igstPaise: 0,
      totalPaise: 88_500_00,
    });
  });

  it('numbers documents by Indian financial year', () => {
    expect(financialYear('2026-12-14')).toBe('2026-27');
    expect(financialYear('2027-03-31')).toBe('2026-27');
    expect(financialYear('2027-04-01')).toBe('2027-28');
    expect(financialYear('2099-06-01')).toBe('2099-00');
    expect(documentNumber('INV', '2026-12-14', 7)).toBe('INV/2026-27/0007');
  });

  it('buckets overdue amounts by days late', () => {
    expect(ageingBucket('2026-12-14', '2026-12-14')).toBe('current');
    expect(ageingBucket('2026-12-01', '2026-12-14')).toBe('d1_30');
    expect(ageingBucket('2026-10-01', '2026-12-14')).toBe('d61_90');
    expect(ageingBucket('2026-01-01', '2026-12-14')).toBe('d90_plus');
  });

  it('formats paise as rupees the Indian way', () => {
    expect(formatPaise(1_23_456_78)).toBe('₹1,23,456.78');
  });
});

describe('overdueStage', () => {
  it('counts the reminder days passed', () => {
    expect(overdueStage('2026-12-14', '2026-12-14')).toBe(0);
    expect(overdueStage('2026-12-13', '2026-12-14')).toBe(1);
    expect(overdueStage('2026-12-07', '2026-12-14')).toBe(2);
    expect(overdueStage('2026-10-01', '2026-12-14')).toBe(3);
  });
});
