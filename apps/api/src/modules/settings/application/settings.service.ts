import { Inject, Injectable } from '@nestjs/common';
import {
  type CandidateLoginSettings,
  CandidateLoginSettingsSchema,
  DEFAULT_CANDIDATE_LOGIN_SETTINGS,
  SETTING_KEYS,
} from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type Redis from 'ioredis';
import { PrismaService } from '../../../infra/prisma.service';
import { REDIS } from '../../../infra/tokens';
import { AuditService } from '../../activity-audit';
import { PLATFORM_SCOPE, SettingsRepository } from '../infra/settings.repository';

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

  private cacheKey(key: string): string {
    return `settings:${PLATFORM_SCOPE}:${key}`;
  }
}
