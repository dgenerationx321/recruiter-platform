import { z } from 'zod';

// ── Client contracts (FR-ADM-02): fee model, replacement days, payment terms, validity ──

export const FEE_TYPES = ['percent', 'fixed', 'retainer'] as const;
export type FeeType = (typeof FEE_TYPES)[number];
export const FEE_TYPE_LABEL: Record<FeeType, string> = {
  percent: 'Percent of annual CTC',
  fixed: 'Fixed fee per hire',
  retainer: 'Monthly retainer',
};

const isoDate = z.iso.date();
const rupees = z.number().min(0).max(1_00_00_00_000);

/** Fees are entered in rupees and percent; stored as paise and basis points. */
export const ContractRequestSchema = z
  .object({
    feeType: z.enum(FEE_TYPES),
    /** For percent: e.g. 8.33 (% of annual CTC). */
    feePercent: z.number().min(0).max(100).nullable().default(null),
    /** For fixed: rupees per hire. For retainer: rupees per month. */
    feeAmountRupees: rupees.nullable().default(null),
    replacementDays: z.number().int().min(0).max(365).default(90),
    paymentTermsDays: z.number().int().min(0).max(180).default(30),
    validFrom: isoDate,
    validTo: isoDate.nullable().default(null),
    notes: z
      .string()
      .trim()
      .max(1_000)
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .default(null),
  })
  .superRefine((c, ctx) => {
    if (c.feeType === 'percent' && (c.feePercent === null || c.feePercent <= 0)) {
      ctx.addIssue({ code: 'custom', path: ['feePercent'], message: 'Enter the fee percentage' });
    }
    if (c.feeType !== 'percent' && (c.feeAmountRupees === null || c.feeAmountRupees <= 0)) {
      ctx.addIssue({ code: 'custom', path: ['feeAmountRupees'], message: 'Enter the fee amount' });
    }
    if (c.validTo && c.validTo < c.validFrom) {
      ctx.addIssue({ code: 'custom', path: ['validTo'], message: 'Ends before it starts' });
    }
  });
export type ContractRequest = z.output<typeof ContractRequestSchema>;
export type ContractInput = z.input<typeof ContractRequestSchema>;

export interface ContractItem {
  id: string;
  clientOrgId: string;
  feeType: FeeType;
  /** Basis points: 833 = 8.33%. */
  feePercentBp: number | null;
  feeAmountPaise: number | null;
  replacementDays: number;
  paymentTermsDays: number;
  validFrom: string;
  validTo: string | null;
  notes: string | null;
  /** In force today. */
  active: boolean;
  version: number;
}

/** The placement fee for one hire under a contract, in paise; retainers bill monthly instead. */
export function placementFeePaise(
  contract: { feeType: FeeType; feePercentBp: number | null; feeAmountPaise: number | null },
  offeredCtcPaise: number,
): number {
  if (contract.feeType === 'percent') {
    return Math.round((offeredCtcPaise * (contract.feePercentBp ?? 0)) / 10_000);
  }
  if (contract.feeType === 'fixed') return contract.feeAmountPaise ?? 0;
  return 0;
}

/** "8.33% of CTC", "₹1,50,000 per hire", "₹2,00,000 a month". */
export function describeFee(c: {
  feeType: FeeType;
  feePercentBp: number | null;
  feeAmountPaise: number | null;
}): string {
  const rupee = (p: number | null) =>
    `₹${((p ?? 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  if (c.feeType === 'percent') return `${((c.feePercentBp ?? 0) / 100).toString()}% of CTC`;
  if (c.feeType === 'fixed') return `${rupee(c.feeAmountPaise)} per hire`;
  return `${rupee(c.feeAmountPaise)} a month`;
}
