import { z } from 'zod';
import { APPLICATION_STAGES } from '../applications/applications';
import { PERMISSION_CODES, type PermissionCode, SCOPES } from '../iam/permissions';

// ── Admin configuration: custom roles, AI settings and feature flags ──

/** FR-ADM-04: a custom role our admins define. Candidates' role stays fixed. */
export const RoleRequestSchema = z
  .object({
    name: z.string().trim().min(2, 'Name the role').max(100),
    description: z
      .string()
      .trim()
      .max(500)
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .default(null),
    userType: z.enum(['internal', 'client']),
    grants: z
      .array(
        z.object({
          code: z.enum(PERMISSION_CODES as [PermissionCode, ...PermissionCode[]]),
          scope: z.enum(SCOPES),
        }),
      )
      .min(1, 'Give the role at least one permission')
      .refine((g) => new Set(g.map((x) => x.code)).size === g.length, 'Each permission once'),
  })
  .superRefine((r, ctx) => {
    r.grants.forEach((g, i) => {
      if (g.code === 'candidates.self.manage') {
        ctx.addIssue({
          code: 'custom',
          path: ['grants', i, 'code'],
          message: 'Reserved for candidates',
        });
      }
      // A client's people only ever see their own company.
      if (r.userType === 'client' && g.scope !== 'own' && g.scope !== 'org') {
        ctx.addIssue({
          code: 'custom',
          path: ['grants', i, 'scope'],
          message: 'Client roles use own or org scope',
        });
      }
    });
  });
export type RoleRequest = z.output<typeof RoleRequestSchema>;
export type RoleInput = z.input<typeof RoleRequestSchema>;

/** FR-ADM-08: how AI is used and what it may cost. */
export const AiSettingsSchema = z
  .object({
    /** auto: use the configured provider; rules: never call a model. */
    mode: z.enum(['auto', 'rules']).default('auto'),
    /** Score at or above which a candidate is a strong fit. */
    strongThreshold: z.number().int().min(1).max(100).default(75),
    /** Score at or above which a candidate is a possible fit. */
    possibleThreshold: z.number().int().min(0).max(99).default(55),
    /** Monthly AI spend in US dollars after which the rules stand in; null for no cap. */
    monthlySpendCapUsd: z.number().min(0).max(1_000_000).nullable().default(null),
  })
  .refine((s) => s.possibleThreshold < s.strongThreshold, {
    path: ['possibleThreshold'],
    message: 'Below the strong threshold',
  });
export type AiSettings = z.output<typeof AiSettingsSchema>;
export const DEFAULT_AI_SETTINGS: AiSettings = AiSettingsSchema.parse({});

/** FR-ADM-12: features an admin can switch off platform-wide. */
export const FEATURE_FLAGS = {
  jobAlerts: 'Job alerts for candidates',
  resumeBuilder: 'Resume builder for candidates',
  aiMatching: 'Find matches in the pipeline',
  jdDrafts: 'AI job-description drafts',
  candidateMessages: 'Messages between candidates and recruiters',
  whatsapp: 'WhatsApp copies of key messages',
} as const;
export type FeatureFlag = keyof typeof FEATURE_FLAGS;
export const FeatureFlagsSchema = z.object(
  Object.fromEntries(
    Object.keys(FEATURE_FLAGS).map((k) => [k, z.boolean().default(true)]),
  ) as Record<FeatureFlag, z.ZodDefault<z.ZodBoolean>>,
);
export type FeatureFlags = z.output<typeof FeatureFlagsSchema>;
export const DEFAULT_FEATURE_FLAGS: FeatureFlags = FeatureFlagsSchema.parse({});

export const PLATFORM_SETTING_KEYS = {
  ai: 'ai.settings',
  features: 'platform.features',
} as const;

/**
 * FR-ADM-06: a client's own names for pipeline stages ("L1 call done" → "HR screen"). Keys and
 * categories never change, so reports still work across clients.
 */
export const StageNamesSchema = z.partialRecord(
  z.enum(APPLICATION_STAGES),
  z.string().trim().min(2, 'At least two letters').max(40),
);
export type StageNames = z.output<typeof StageNamesSchema>;

export const stageNamesScope = (clientOrgId: string) => `client:${clientOrgId}`;
export const STAGE_NAMES_KEY = 'pipeline.stage_names';

/** This month's AI usage, for the settings page. */
export interface AiUsage {
  month: string;
  costUsd: number;
  runs: number;
  byFeature: { feature: string; costUsd: number; runs: number }[];
}
