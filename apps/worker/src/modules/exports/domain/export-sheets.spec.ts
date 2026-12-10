import {
  type CandidateRow,
  candidateSheet,
  type InvoiceRow,
  invoiceSheet,
  lakhs,
  pipelineSheet,
  safeCell,
} from './export-sheets';

const candidate: CandidateRow = {
  fullName: 'Asha Rao',
  headline: null,
  currentTitle: 'Engineer',
  currentCompany: 'Acme',
  totalExpMonths: 50,
  location: 'Pune',
  currentCtcPaise: 12_50_000_00n,
  expectedCtcPaise: null,
  noticeDays: 30,
  skills: ['Java', 'AWS'],
  email: 'asha@example.com',
  phone: '+919800000000',
  lastActiveAt: null,
  updatedAt: new Date('2026-12-01T00:00:00Z'),
};

describe('export sheets', () => {
  it('leaves contact columns out unless allowed', () => {
    expect(candidateSheet(false).map((c) => c.header)).not.toContain('Email');
    expect(candidateSheet(true).map((c) => c.header)).toEqual(
      expect.arrayContaining(['Email', 'Phone']),
    );
  });

  it('shows money in lakhs and experience in years', () => {
    const cols = candidateSheet(false);
    const value = (h: string) => cols.find((c) => c.header === h)?.value(candidate);
    expect(value('Current CTC (LPA)')).toBe(12.5);
    expect(value('Experience (years)')).toBe(4.2);
    expect(value('Skills')).toBe('Java, AWS');
    expect(lakhs(null)).toBeNull();
  });

  it("uses the client's stage names in a pipeline", () => {
    const cols = pipelineSheet(false, { l1_done: 'Phone screen' });
    const stage = cols.find((c) => c.header === 'Stage');
    const row = {
      candidate,
      stage: 'l1_done',
      status: 'active',
      source: 'applied',
      aiScore: 81,
      appliedAt: new Date(),
      lastStageChangeAt: new Date(),
      owner: 'Rohan',
    };
    expect(stage?.value(row)).toBe('Phone screen');
    expect(stage?.value({ ...row, stage: 'submitted' })).toBe('Submitted');
  });

  it('works out the balance an invoice still has', () => {
    const inv: InvoiceRow = {
      invoiceNo: 'INV/2026-27/0001',
      clientName: 'Acme',
      kind: 'placement',
      status: 'partially_paid',
      issueDate: null,
      dueDate: null,
      placeOfSupply: 'Karnataka',
      subtotalPaise: 1_00_000_00n,
      cgstPaise: 0n,
      sgstPaise: 0n,
      igstPaise: 18_000_00n,
      totalPaise: 1_18_000_00n,
      paidPaise: 18_000_00n,
      creditedPaise: 0n,
    };
    const balance = invoiceSheet().find((c) => c.header === 'Balance (₹)');
    expect(balance?.value(inv)).toBe(100_000);
    expect(balance?.value({ ...inv, status: 'cancelled' })).toBe(0);
  });

  it('stops text from running as a formula', () => {
    expect(safeCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(safeCell('-5')).toBe(`'-5`);
    expect(safeCell('Asha')).toBe('Asha');
    expect(safeCell(5)).toBe(5);
  });
});
