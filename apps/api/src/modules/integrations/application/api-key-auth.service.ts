import { HttpStatus, Injectable } from '@nestjs/common';
import { API_KEY_LIMITS, type ApiKeyScope, CommonErrorCode, parseApiKey } from '@recruit/contracts';
import { AppError, safeEqualHex, sha256Hex } from '@recruit/server-core';
import { RateLimiter } from '../../../infra/rate-limiter';
import { ApiKeysRepository } from '../infra/api-keys.repository';

/** The partner behind a request, once its key checks out. */
export interface PartnerCaller {
  keyId: string;
  name: string;
  orgId: string;
  scopes: ApiKeyScope[];
}

const unauthenticated = () =>
  new AppError(CommonErrorCode.UNAUTHENTICATED, 'A valid API key is required', {
    status: HttpStatus.UNAUTHORIZED,
  });

/** FR-PLT-09: checks a partner key, its scope and its rate limit. */
@Injectable()
export class ApiKeyAuth {
  constructor(
    private readonly repository: ApiKeysRepository,
    private readonly limiter: RateLimiter,
  ) {}

  async verify(header: string | undefined, scope: ApiKeyScope): Promise<PartnerCaller> {
    const raw = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const parsed = raw ? parseApiKey(raw) : null;
    if (!parsed) throw unauthenticated();
    const row = await this.repository.byPrefix(parsed.prefix);
    const now = new Date();
    if (
      !row ||
      row.revokedAt ||
      (row.expiresAt && row.expiresAt <= now) ||
      !safeEqualHex(sha256Hex(parsed.secret), row.secretHash)
    ) {
      throw unauthenticated();
    }
    const scopes = row.scopes as ApiKeyScope[];
    if (!scopes.includes(scope)) {
      throw new AppError(CommonErrorCode.FORBIDDEN, `This key does not have ${scope}`, {
        status: HttpStatus.FORBIDDEN,
        details: { scope },
      });
    }
    const limit = await this.limiter.hit('api_key', row.id, API_KEY_LIMITS.perMinute, 60);
    if (!limit.allowed) {
      throw new AppError(CommonErrorCode.RATE_LIMITED, 'Too many requests for this key', {
        status: HttpStatus.TOO_MANY_REQUESTS,
        details: { retryAfterSeconds: limit.retryAfterSeconds },
      });
    }
    await this.repository.touch(row.id, now);
    return { keyId: row.id, name: row.name, orgId: row.orgId, scopes };
  }
}
