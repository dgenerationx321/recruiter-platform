import { z } from 'zod';
import { EmailSchema } from '../auth/auth';
import type { PersonRef } from '../organizations/organizations';

/** Modules that write audit entries: the first segment of an action like auth.login.failed. */
export const AUDIT_MODULES = ['auth', 'iam', 'organizations', 'masters', 'settings'] as const;
export type AuditModule = (typeof AUDIT_MODULES)[number];

export const AUDIT_ENTITY_TYPES = [
  'user',
  'session',
  'organization',
  'team',
  'master',
  'setting',
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

export const AUDIT_ACTOR_TYPES = ['user', 'system', 'anonymous'] as const;
export type AuditActorType = (typeof AUDIT_ACTOR_TYPES)[number];

/** FR-ADM-10. `from`/`to` are IST calendar days (YYYY-MM-DD), both inclusive. */
export const ListAuditLogsQuerySchema = z
  .object({
    module: z.enum(AUDIT_MODULES).optional(),
    /** Exact action or a dotted prefix, e.g. "auth.login" matches auth.login.failed. */
    action: z
      .string()
      .trim()
      .regex(/^[a-z_]+(\.[a-z_]+)*$/, 'Use a dotted action such as auth.login')
      .max(80)
      .optional(),
    entityType: z.enum(AUDIT_ENTITY_TYPES).optional(),
    entityId: z.string().trim().min(1).max(40).optional(),
    actorEmail: EmailSchema.optional(),
    actorType: z.enum(AUDIT_ACTOR_TYPES).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    cursor: z
      .string()
      .regex(/^[1-9]\d{0,18}$/)
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    message: 'Start date must be on or before the end date',
    path: ['to'],
  });
export type ListAuditLogsQuery = z.output<typeof ListAuditLogsQuerySchema>;

export interface AuditLogItem {
  id: string;
  createdAt: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorType: AuditActorType;
  actor: PersonRef | null;
  orgId: string | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  before: unknown;
  after: unknown;
}
