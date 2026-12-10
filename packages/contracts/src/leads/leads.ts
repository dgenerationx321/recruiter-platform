import { z } from 'zod';
import { CreateOrgRequestSchema } from '../organizations/organizations';

// ── BD leads (FR-BD-01, FR-BD-02) ──

export const LEAD_STAGES = ['new', 'contacted', 'proposal', 'won', 'lost'] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export const LEAD_STAGE_LABEL: Record<LeadStage, string> = {
  new: 'New',
  contacted: 'Contacted',
  proposal: 'Proposal',
  won: 'Won',
  lost: 'Lost',
};
/** Open stages a lead can be moved between; Won only by converting it into a client. */
export const OPEN_LEAD_STAGES = ['new', 'contacted', 'proposal'] as const;

export const LEAD_SOURCES = [
  'website',
  'referral',
  'event',
  'outbound',
  'partner',
  'other',
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const LEAD_SOURCE_LABEL: Record<LeadSource, string> = {
  website: 'Hire with us form',
  referral: 'Referral',
  event: 'Event',
  outbound: 'Outbound',
  partner: 'CRM or partner (API)',
  other: 'Other',
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null);

const leadFields = {
  companyName: z.string().trim().min(2, 'Enter the company name').max(200),
  contactName: z.string().trim().min(2, 'Enter your name').max(120),
  email: z.email('Enter a valid work email').trim().toLowerCase().max(254),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 -]{8,16}$/, 'Enter a valid phone number')
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v.replace(/[ -]/g, '')))
    .nullable()
    .default(null),
  city: optionalText(100),
  openings: z.number().int().min(1).max(10_000).nullable().default(null),
  hiringNeeds: optionalText(2_000),
};

/** FR-PLT-09: a lead pushed in by a CRM or partner with a `leads:write` key. */
export const PartnerLeadRequestSchema = z.object(leadFields);
export type PartnerLeadRequest = z.output<typeof PartnerLeadRequestSchema>;

/** The public "Hire with us" form. `website` is a honeypot: people never see or fill it. */
export const PublicLeadRequestSchema = z.object({
  ...leadFields,
  website: z.string().max(200).optional(),
});
export type PublicLeadRequest = z.output<typeof PublicLeadRequestSchema>;
export type PublicLeadInput = z.input<typeof PublicLeadRequestSchema>;

export const CreateLeadRequestSchema = z.object({
  ...leadFields,
  source: z.enum(LEAD_SOURCES).default('outbound'),
  ownerId: z.string().length(26).nullable().default(null),
});
export type CreateLeadRequest = z.output<typeof CreateLeadRequestSchema>;
export type CreateLeadInput = z.input<typeof CreateLeadRequestSchema>;

export const UpdateLeadRequestSchema = z
  .object({
    version: z.number().int().positive(),
    stage: z.enum([...OPEN_LEAD_STAGES, 'lost']).optional(),
    ownerId: z.string().length(26).nullable().optional(),
    nextFollowUpOn: z.iso.date().nullable().optional(),
    lostReason: z.string().trim().min(3, 'Say why it was lost').max(300).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.stage === 'lost' && !v.lostReason) {
      ctx.addIssue({ code: 'custom', path: ['lostReason'], message: 'Say why it was lost' });
    }
  });
export type UpdateLeadRequest = z.output<typeof UpdateLeadRequestSchema>;
export type UpdateLeadInput = z.input<typeof UpdateLeadRequestSchema>;

export const LeadNoteRequestSchema = z.object({
  body: z.string().trim().min(1, 'Write a note').max(2_000),
});
export type LeadNoteRequest = z.output<typeof LeadNoteRequestSchema>;

/** Won: the lead becomes a client organization, prefilled from the lead. */
export const ConvertLeadRequestSchema = CreateOrgRequestSchema.extend({
  version: z.number().int().positive(),
});
export type ConvertLeadRequest = z.output<typeof ConvertLeadRequestSchema>;
export type ConvertLeadInput = z.input<typeof ConvertLeadRequestSchema>;

export const LeadListQuerySchema = z.object({
  stage: z.enum(LEAD_STAGES).optional(),
  q: z.string().trim().max(100).optional(),
  mine: z.stringbool().optional(),
});
export type LeadListQuery = z.output<typeof LeadListQuerySchema>;
export type LeadListParams = { stage?: LeadStage; q?: string; mine?: 'true' };

export interface LeadNote {
  id: string;
  body: string;
  author: { id: string; name: string } | null;
  createdAt: string;
}

export interface LeadItem {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string | null;
  city: string | null;
  openings: number | null;
  hiringNeeds: string | null;
  source: LeadSource;
  stage: LeadStage;
  owner: { id: string; name: string } | null;
  nextFollowUpOn: string | null;
  lostReason: string | null;
  convertedOrgId: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface LeadDetail extends LeadItem {
  notes: LeadNote[];
}

export interface LeadBoard {
  /** Every lead the reader may see, newest first; the UI groups them by stage. */
  items: LeadItem[];
  counts: Record<LeadStage, number>;
}
