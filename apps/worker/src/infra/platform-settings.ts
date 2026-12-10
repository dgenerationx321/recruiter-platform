import { Injectable } from '@nestjs/common';
import {
  type AiSettings,
  AiSettingsSchema,
  DEFAULT_AI_SETTINGS,
  DEFAULT_FEATURE_FLAGS,
  type FeatureFlags,
  FeatureFlagsSchema,
  PLATFORM_SETTING_KEYS,
} from '@recruit/contracts';
import type { z } from 'zod';
import { PrismaService } from './prisma.service';

const TTL_MS = 60_000;

/**
 * Admin settings the worker honours (FR-ADM-08, FR-ADM-12): the AI mode, score thresholds and
 * spend cap, and feature switches. Read from the settings table, kept for a minute.
 */
@Injectable()
export class PlatformSettings {
  private readonly cache = new Map<string, { at: number; value: unknown }>();

  constructor(private readonly prisma: PrismaService) {}

  ai(): Promise<AiSettings> {
    return this.read(PLATFORM_SETTING_KEYS.ai, AiSettingsSchema, DEFAULT_AI_SETTINGS);
  }

  features(): Promise<FeatureFlags> {
    return this.read(PLATFORM_SETTING_KEYS.features, FeatureFlagsSchema, DEFAULT_FEATURE_FLAGS);
  }

  /** AI spend so far this calendar month (UTC), in US dollars. */
  async monthSpendUsd(now = new Date()): Promise<number> {
    const hit = this.cache.get('spend');
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value as number;
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const sum = await this.prisma.client.aiRun.aggregate({
      where: { createdAt: { gte: start } },
      _sum: { costMicroUsd: true },
    });
    const usd = Number(sum._sum.costMicroUsd ?? 0n) / 1_000_000;
    this.cache.set('spend', { at: Date.now(), value: usd });
    return usd;
  }

  private async read<T>(key: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
    const row = await this.prisma.client.setting.findUnique({
      where: { scope_key: { scope: 'platform', key } },
    });
    const parsed = schema.safeParse(row?.value ?? {});
    const value = parsed.success ? parsed.data : fallback;
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }
}
