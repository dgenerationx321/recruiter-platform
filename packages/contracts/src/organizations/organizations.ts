import { z } from 'zod';
import { EmailSchema } from '../auth/auth';
import { checkGstin } from './gstin';

export const ORG_STATUSES = ['active', 'on_hold', 'archived'] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];

export const ORG_STATUS_LABEL: Record<OrgStatus, string> = {
  active: 'Active',
  on_hold: 'On hold',
  archived: 'Archived',
};

const GSTIN_MESSAGES = {
  format: 'GSTIN has 15 characters, e.g. 29ABCDE1234F1Z5',
  state: 'The first two digits must be a valid GST state code',
  checksum: 'This GSTIN is not valid. Check for typing mistakes.',
} as const;

export const GstinSchema = z
  .string()
  .transform((v) => v.replace(/\s/g, '').toUpperCase())
  .superRefine((value, ctx) => {
    const problem = checkGstin(value);
    if (problem) ctx.addIssue({ code: 'custom', message: GSTIN_MESSAGES[problem] });
  });

export const PincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');

export const BillingAddressSchema = z.object({
  line1: z.string().trim().min(1, 'Enter the address').max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1, 'Enter the city').max(100),
  state: z.string().trim().min(1, 'Enter the state').max(100),
  pincode: PincodeSchema,
});
export type BillingAddress = z.infer<typeof BillingAddressSchema>;

/** Optional text inputs arrive as "" from forms; treat that as "not provided". */
const optionalText = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    schema.optional(),
  );

const WebsiteSchema = z
  .string()
  .trim()
  .max(255)
  .transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`))
  .pipe(z.url('Enter a valid website, e.g. acme.in'));

const orgFields = {
  name: z.string().trim().min(2, 'Enter the company name').max(200),
  legalName: optionalText(z.string().trim().max(200)),
  gstin: optionalText(GstinSchema),
  website: optionalText(WebsiteSchema),
  billingAddress: BillingAddressSchema.optional(),
  accountManagerId: optionalText(z.string().length(26)),
};

export const CreateOrgRequestSchema = z.object(orgFields);
export type CreateOrgRequest = z.infer<typeof CreateOrgRequestSchema>;

export const UpdateOrgRequestSchema = z.object({
  version: z.number().int().positive(),
  name: orgFields.name.optional(),
  legalName: z.string().trim().max(200).nullable().optional(),
  gstin: GstinSchema.nullable().optional(),
  website: WebsiteSchema.nullable().optional(),
  billingAddress: BillingAddressSchema.nullable().optional(),
  accountManagerId: z.string().length(26).nullable().optional(),
  status: z.enum(ORG_STATUSES).optional(),
});
export type UpdateOrgRequest = z.infer<typeof UpdateOrgRequestSchema>;

export const ListOrgsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(ORG_STATUSES).optional(),
  accountManagerId: z.string().length(26).optional(),
  cursor: z.string().length(26).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListOrgsQuery = z.infer<typeof ListOrgsQuerySchema>;

export interface PersonRef {
  id: string;
  fullName: string | null;
  email: string | null;
}

export interface OrgListItem {
  id: string;
  name: string;
  legalName: string | null;
  gstin: string | null;
  status: OrgStatus;
  accountManager: PersonRef | null;
  userCount: number;
  createdAt: string;
  version: number;
}

export interface OrgDetail extends OrgListItem {
  website: string | null;
  billingAddress: BillingAddress | null;
  updatedAt: string;
}

/** Invite a client user into an organization (FR-CLI-01, FR-CLI-02). */
export const InviteClientUserRequestSchema = z.object({
  email: EmailSchema,
  fullName: z.string().trim().min(1, 'Enter their name').max(150),
  roleKeys: z
    .array(z.enum(['client_admin', 'hiring_manager', 'interviewer']))
    .min(1)
    .max(3),
});
export type InviteClientUserRequest = z.infer<typeof InviteClientUserRequestSchema>;

export const CLIENT_ROLE_KEYS = ['client_admin', 'hiring_manager', 'interviewer'] as const;
