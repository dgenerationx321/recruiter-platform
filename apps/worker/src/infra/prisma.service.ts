import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { createPrismaClient, type PrismaClient } from '@recruit/db';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../config/env';

/** The worker's database client (its own file so infra providers can import it directly). */
@Injectable()
export class PrismaService implements OnApplicationShutdown {
  readonly client: PrismaClient;

  constructor(@InjectEnv() env: WorkerEnv) {
    this.client = createPrismaClient({ url: env.DATABASE_URL });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
