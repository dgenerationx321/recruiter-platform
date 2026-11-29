import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { createPrismaClient, type PrismaClient } from '@recruit/db';
import { InjectEnv } from '@recruit/server-core';
import type { ApiEnv } from '../config/env';

/**
 * Owns the single PrismaClient of the process. Exposed as `.client` rather than by extending
 * PrismaClient, so the tenancy guard (org_id scoping, docs/hld.md §9.2) can wrap it in one place.
 */
@Injectable()
export class PrismaService implements OnApplicationShutdown {
  readonly client: PrismaClient;

  constructor(@InjectEnv() env: ApiEnv) {
    this.client = createPrismaClient({ url: env.DATABASE_URL });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
