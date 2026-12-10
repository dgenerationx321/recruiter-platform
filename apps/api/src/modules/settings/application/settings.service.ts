import { Inject, Injectable } from '@nestjs/common';
import {
  CMS_HOME_KEY,
  type CmsHome,
  CmsHomeSchema,
  type AiSettings,
  AiSettingsSchema,
  type AiUsage,
  DEFAULT_AI_SETTINGS,
  DEFAULT_FEATURE_FLAGS,
  type FeatureFlags,
  FeatureFlagsSchema,
  PLATFORM_SETTING_KEYS,
  STAGE_NAMES_KEY,
  type BillingProfile,
  BillingProfileSchema,
  type StageNames,
  StageNamesSchema,
  stageNamesScope,
  type CandidateLoginSettings,
  CandidateLoginSettingsSchema,
  DEFAULT_CANDIDATE_LOGIN_SETTINGS,
  SETTING_KEYS,
} from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type Redis from 'ioredis';
import type { z } from 'zod';
import { PrismaService } from '../../../infra/prisma.service';
import { REDIS } from '../../../infra/tokens';
import { AuditService } from '../../activity-audit';
import { PLATFORM_SCOPE, SettingsRepository } from '../infra/settings.repository';

const BILLING_PROFILE_KEY = 'billing.profile';
const CACHE_TTL_SECONDS = 60;

/**
 * Admin-controlled configuration (docs/hld.md §9.2 "configuration over code"). Values are
 * validated with the contract schema on read and write; reads are cached briefly in Redis.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly repository: SettingsRepository,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Which one-time-code channels candidates may sign in with. */
  async getCandidateLogin(): Promise<CandidateLoginSettings> {
    const cacheKey = this.cacheKey(SETTING_KEYS.candidateLogin);
    const cached = await this.redis.get(cacheKey).catch(() => null);
    if (cached) {
      const parsed = CandidateLoginSettingsSchema.safeParse(JSON.parse(cached));
      if (parsed.success) return parsed.data;
    }

    const row = await this.repository.find(PLATFORM_SCOPE, SETTING_KEYS.candidateLogin);
    const parsed = CandidateLoginSettingsSchema.safeParse(row?.value);
    const value = parsed.success ? parsed.data : DEFAULT_CANDIDATE_LOGIN_SETTINGS;
    await this.redis
      .set(cacheKey, JSON.stringify(value), 'EX', CACHE_TTL_SECONDS)
      .catch(() => undefined);
    return value;
  }

  async updateCandidateLogin(value: CandidateLoginSettings): Promise<CandidateLoginSettings> {
    const next = CandidateLoginSettingsSchema.parse(value);
    const before = await this.getCandidateLogin();
    await this.prisma.client.$transaction(async (tx) => {
      const row = await this.repository.upsert(
        PLATFORM_SCOPE,
        SETTING_KEYS.candidateLogin,
        { ...next },
        RequestContext.actor()?.userId ?? null,
        tx,
      );
      await this.audit.record(
        {
          action: 'settings.updated',
          entityType: 'setting',
          entityId: row.id.toString(),
          before: { key: SETTING_KEYS.candidateLogin, ...before },
          after: { key: SETTING_KEYS.candidateLogin, ...next },
        },
        tx,
      );
    });
    await this.redis.del(this.cacheKey(SETTING_KEYS.candidateLogin)).catch(() => undefined);
    return next;
  }

  /** FR-ADM-08: AI mode, score thresholds and the monthly spend cap. */
  getAi(): Promise<AiSettings> {
    return this.read(PLATFORM_SETTING_KEYS.ai, AiSettingsSchema, DEFAULT_AI_SETTINGS);
  }

  updateAi(value: AiSettings): Promise<AiSettings> {
    return this.write(PLATFORM_SETTING_KEYS.ai, AiSettingsSchema, value, () => this.getAi());
  }

  /** FR-ADM-12: features switched on or off platform-wide. */
  getFeatures(): Promise<FeatureFlags> {
    return this.read(PLATFORM_SETTING_KEYS.features, FeatureFlagsSchema, DEFAULT_FEATURE_FLAGS);
  }

  updateFeatures(value: FeatureFlags): Promise<FeatureFlags> {
    return this.write(PLATFORM_SETTING_KEYS.features, FeatureFlagsSchema, value, () =>
      this.getFeatures(),
    );
  }

  /** FR-ADM-09: our own details for invoices; null until finance sets them. */
  getBillingProfile(): Promise<BillingProfile | null> {
    return this.read(BILLING_PROFILE_KEY, BillingProfileSchema.nullable(), null);
  }

  updateBillingProfile(value: BillingProfile): Promise<BillingProfile> {
    return this.write(
      BILLING_PROFILE_KEY,
      BillingProfileSchema,
      value,
      async () => (await this.getBillingProfile()) ?? ({} as BillingProfile),
    );
  }

  /** FR-ADM-11: the job board's home page content; built-in defaults until edited. */
  getCmsHome(): Promise<CmsHome> {
    return this.read(CMS_HOME_KEY, CmsHomeSchema, CmsHomeSchema.parse({}));
  }

  updateCmsHome(value: CmsHome): Promise<CmsHome> {
    return this.write(CMS_HOME_KEY, CmsHomeSchema, value, () => this.getCmsHome());
  }

  /** FR-ADM-06: a client's names for pipeline stages (empty when none are set). */
  getStageNames(clientOrgId: string): Promise<StageNames> {
    return this.read(STAGE_NAMES_KEY, StageNamesSchema, {}, stageNamesScope(clientOrgId));
  }

  updateStageNames(clientOrgId: string, value: StageNames): Promise<StageNames> {
    return this.write(
      STAGE_NAMES_KEY,
      StageNamesSchema,
      value,
      () => this.getStageNames(clientOrgId),
      stageNamesScope(clientOrgId),
    );
  }

  /** This month's AI runs and cost, from the gateway's ledger. */
  async aiUsage(now = new Date()): Promise<AiUsage> {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const rows = await this.prisma.client.aiRun.groupBy({
      by: ['feature'],
      where: { createdAt: { gte: start } },
      _sum: { costMicroUsd: true },
      _count: { _all: true },
    });
    const byFeature = rows
      .map((r) => ({
        feature: r.feature,
        costUsd: Number(r._sum.costMicroUsd ?? 0n) / 1_000_000,
        runs: r._count._all,
      }))
      .sort((a, b) => b.costUsd - a.costUsd);
    return {
      month: start.toISOString().slice(0, 7),
      costUsd: byFeature.reduce((sum, f) => sum + f.costUsd, 0),
      runs: byFeature.reduce((sum, f) => sum + f.runs, 0),
      byFeature,
    };
  }

  private async read<T>(
    key: string,
    schema: z.ZodType<T>,
    fallback: T,
    scope: string = PLATFORM_SCOPE,
  ): Promise<T> {
    const cacheKey = this.cacheKey(key, scope);
    const cached = await this.redis.get(cacheKey).catch(() => null);
    if (cached) {
      const parsed = schema.safeParse(JSON.parse(cached));
      if (parsed.success) return parsed.data;
    }
    const row = await this.repository.find(scope, key);
    const parsed = schema.safeParse(row?.value ?? {});
    const value = parsed.success ? parsed.data : fallback;
    await this.redis
      .set(cacheKey, JSON.stringify(value), 'EX', CACHE_TTL_SECONDS)
      .catch(() => undefined);
    return value;
  }

  private async write<T extends object>(
    key: string,
    schema: z.ZodType<T>,
    value: T,
    current: () => Promise<T>,
    scope: string = PLATFORM_SCOPE,
  ): Promise<T> {
    const next = schema.parse(value);
    const before = await current();
    await this.prisma.client.$transaction(async (tx) => {
      const row = await this.repository.upsert(
        scope,
        key,
        { ...next },
        RequestContext.actor()?.userId ?? null,
        tx,
      );
      await this.audit.record(
        {
          action: 'settings.updated',
          entityType: 'setting',
          entityId: row.id.toString(),
          before: { key, ...before },
          after: { key, ...next },
        },
        tx,
      );
    });
    await this.redis.del(this.cacheKey(key, scope)).catch(() => undefined);
    return next;
  }

  private cacheKey(key: string, scope: string = PLATFORM_SCOPE): string {
    return `settings:${scope}:${key}`;
  }
}
