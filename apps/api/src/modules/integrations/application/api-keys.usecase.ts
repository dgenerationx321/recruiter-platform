import { randomBytes, randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  API_KEY_LIMITS,
  type ApiKeyCreated,
  type ApiKeyItem,
  type ApiKeyScope,
  CommonErrorCode,
  type CreateApiKeyRequest,
  newId,
} from '@recruit/contracts';
import { AppError, RequestContext, sha256Hex } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { ClientDirectory } from '../../organizations';
import { type ApiKeyRow, ApiKeysRepository } from '../infra/api-keys.repository';

const ALPHANUMERIC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

const newPrefix = () =>
  Array.from({ length: 10 }, () => ALPHANUMERIC[randomInt(ALPHANUMERIC.length)]).join('');

function toItem(row: ApiKeyRow): ApiKeyItem {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes as ApiKeyScope[],
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** FR-PLT-09: super admins issue and revoke partner API keys. The full key is shown once. */
@Injectable()
export class ApiKeysUseCase {
  constructor(
    private readonly repository: ApiKeysRepository,
    private readonly clients: ClientDirectory,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<ApiKeyItem[]> {
    return (await this.repository.list(await this.clients.platformOrgId())).map(toItem);
  }

  async create(input: CreateApiKeyRequest): Promise<ApiKeyCreated> {
    const orgId = await this.clients.platformOrgId();
    if ((await this.repository.activeCount(orgId)) >= API_KEY_LIMITS.keys) {
      throw new AppError('API_KEY_LIMIT', `Up to ${API_KEY_LIMITS.keys} active keys`, {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
      });
    }
    const { userId } = RequestContext.requireActor();
    const id = newId();
    const prefix = newPrefix();
    const secretPart = randomBytes(32).toString('base64url');
    const row = await this.repository.transaction(async (tx) => {
      const created = await tx.apiKey.create({
        data: {
          id,
          orgId,
          name: input.name,
          prefix,
          secretHash: sha256Hex(secretPart),
          scopes: input.scopes,
          expiresAt: input.expiresInDays
            ? new Date(Date.now() + input.expiresInDays * 86_400_000)
            : null,
          createdBy: userId,
        },
      });
      await this.audit.record(
        {
          action: 'integrations.api_key.created',
          entityType: 'api_key',
          entityId: id,
          orgId,
          after: { name: input.name, prefix, scopes: input.scopes },
        },
        tx,
      );
      return created;
    });
    return { key: toItem(row), secret: `rk_${prefix}_${secretPart}` };
  }

  async revoke(id: string): Promise<ApiKeyItem> {
    const orgId = await this.clients.platformOrgId();
    const row = await this.repository.find(id, orgId);
    if (!row) {
      throw new AppError(CommonErrorCode.NOT_FOUND, 'API key not found', {
        status: HttpStatus.NOT_FOUND,
      });
    }
    if (row.revokedAt) return toItem(row);
    const saved = await this.repository.transaction(async (tx) => {
      const updated = await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
      await this.audit.record(
        {
          action: 'integrations.api_key.revoked',
          entityType: 'api_key',
          entityId: id,
          orgId,
          before: { name: row.name, prefix: row.prefix },
        },
        tx,
      );
      return updated;
    });
    return toItem(saved);
  }
}
