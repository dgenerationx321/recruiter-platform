import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { createPrismaClient, type PrismaClient } from '@recruit/db';
import { ENV, InjectEnv, SecretBox } from '@recruit/server-core';
import Redis from 'ioredis';
import type { WorkerEnv } from '../config/env';
import { OutboxWriter } from './outbox-writer';
import { PlatformSettings } from './platform-settings';

export { OutboxWriter } from './outbox-writer';
export { PlatformSettings } from './platform-settings';

export const REDIS = Symbol('REDIS');
export const SECRET_BOX = Symbol('SECRET_BOX');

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

/** Plain Redis client for health checks and ad-hoc use; BullMQ manages its own connections. */
@Injectable()
class RedisLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Redis');

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.redis.connect().catch((error: Error) => {
      this.logger.warn(`Redis not reachable at startup: ${error.message}`);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status === 'ready') await this.redis.quit();
    else this.redis.disconnect();
  }
}

@Global()
@Module({
  providers: [
    PrismaService,
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: WorkerEnv) => {
        const redis = new Redis(env.REDIS_URL, {
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
        });
        redis.on('error', () => undefined); // surfaced through /health/ready and RedisLifecycle
        return redis;
      },
    },
    {
      provide: SECRET_BOX,
      inject: [ENV],
      useFactory: (env: WorkerEnv) => new SecretBox(env.APP_ENCRYPTION_KEY),
    },
    RedisLifecycle,
    OutboxWriter,
    PlatformSettings,
  ],
  exports: [PrismaService, REDIS, SECRET_BOX, OutboxWriter, PlatformSettings],
})
export class InfraModule {}
