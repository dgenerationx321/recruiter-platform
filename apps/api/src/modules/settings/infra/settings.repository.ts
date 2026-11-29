import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export const PLATFORM_SCOPE = 'platform';

@Injectable()
export class SettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(scope: string, key: string, db: DbClient = this.prisma.client) {
    return db.setting.findUnique({ where: { scope_key: { scope, key } } });
  }

  async upsert(
    scope: string,
    key: string,
    value: Prisma.InputJsonValue,
    updatedBy: string | null,
    db: DbClient = this.prisma.client,
  ) {
    return db.setting.upsert({
      where: { scope_key: { scope, key } },
      create: { scope, key, value, updatedBy },
      update: { value, updatedBy, version: { increment: 1 } },
    });
  }
}
