import { Injectable } from '@nestjs/common';
import type { Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type ApiKeyRow = Prisma.ApiKeyGetPayload<object>;

/** Partner API keys; only a hash of each secret is stored. */
@Injectable()
export class ApiKeysRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn);
  }

  list(orgId: string): Promise<ApiKeyRow[]> {
    return this.prisma.client.apiKey.findMany({ where: { orgId }, orderBy: { createdAt: 'desc' } });
  }

  activeCount(orgId: string): Promise<number> {
    return this.prisma.client.apiKey.count({ where: { orgId, revokedAt: null } });
  }

  find(id: string, orgId: string): Promise<ApiKeyRow | null> {
    return this.prisma.client.apiKey.findFirst({ where: { id, orgId } });
  }

  byPrefix(prefix: string): Promise<ApiKeyRow | null> {
    return this.prisma.client.apiKey.findUnique({ where: { prefix } });
  }

  /** At most once a minute per key, so busy partners do not write on every call. */
  async touch(id: string, now: Date): Promise<void> {
    await this.prisma.client.apiKey.updateMany({
      where: {
        id,
        OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(now.getTime() - 60_000) } }],
      },
      data: { lastUsedAt: now },
    });
  }
}
