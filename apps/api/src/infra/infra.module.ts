import { S3Client } from '@aws-sdk/client-s3';
import { Client as ElasticsearchClient } from '@elastic/elasticsearch';
import {
  Global,
  Inject,
  Injectable,
  Logger,
  Module,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ENV, SecretBox } from '@recruit/server-core';
import Redis from 'ioredis';
import type { ApiEnv } from '../config/env';
import { OutboxService } from './outbox.service';
import { PrismaService } from './prisma.service';
import { RateLimiter } from './rate-limiter';
import { ELASTICSEARCH, OBJECT_STORAGE, REDIS, SECRET_BOX } from './tokens';

export { ELASTICSEARCH, OBJECT_STORAGE, REDIS, SECRET_BOX } from './tokens';

/** A Redis client that fails fast while disconnected and logs only state changes. */
function createRedis(url: string, logger: Logger): Redis {
  const redis = new Redis(url, {
    // Connected explicitly during bootstrap (InfraLifecycle) so the first request finds it ready.
    lazyConnect: true,
    // Commands error at once while disconnected instead of queueing, so callers and health
    // checks see an outage immediately. ioredis keeps reconnecting in the background.
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  let healthy = true;
  redis.on('ready', () => {
    if (!healthy) logger.log('Redis connection restored');
    healthy = true;
  });
  redis.on('error', (error: Error) => {
    if (healthy) logger.warn(`Redis connection error: ${error.message}`);
    healthy = false;
  });
  return redis;
}

@Injectable()
class InfraLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Infra');

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ELASTICSEARCH) private readonly elasticsearch: ElasticsearchClient,
    @Inject(OBJECT_STORAGE) private readonly storage: S3Client,
  ) {}

  /** Connect before serving traffic, but boot anyway if Redis is down: /health/ready reports it. */
  async onApplicationBootstrap(): Promise<void> {
    await this.redis.connect().catch((error: Error) => {
      this.logger.warn(`Redis not reachable at startup: ${error.message}`);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    this.storage.destroy();
    // quit() needs a live connection; disconnect() also stops the reconnect loop.
    const closeRedis = this.redis.status === 'ready' ? this.redis.quit() : this.redis.disconnect();
    await Promise.allSettled([closeRedis, this.elasticsearch.close()]);
  }
}

/**
 * Clients for the shared data stores (MySQL, Redis, Elasticsearch, object storage).
 * Business modules use them only from their own infra/ repositories, never from controllers
 * or use cases.
 */
@Global()
@Module({
  providers: [
    PrismaService,
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: ApiEnv) => createRedis(env.REDIS_URL, new Logger('Redis')),
    },
    {
      provide: ELASTICSEARCH,
      inject: [ENV],
      useFactory: (env: ApiEnv) =>
        new ElasticsearchClient({
          node: env.ELASTICSEARCH_URL,
          requestTimeout: 5_000,
          maxRetries: 1,
        }),
    },
    {
      provide: OBJECT_STORAGE,
      inject: [ENV],
      useFactory: (env: ApiEnv) =>
        new S3Client({
          endpoint: env.S3_ENDPOINT,
          region: env.S3_REGION,
          forcePathStyle: env.S3_FORCE_PATH_STYLE,
          credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
        }),
    },
    {
      provide: SECRET_BOX,
      inject: [ENV],
      useFactory: (env: ApiEnv) => new SecretBox(env.APP_ENCRYPTION_KEY),
    },
    RateLimiter,
    OutboxService,
    InfraLifecycle,
  ],
  exports: [
    PrismaService,
    REDIS,
    ELASTICSEARCH,
    OBJECT_STORAGE,
    SECRET_BOX,
    RateLimiter,
    OutboxService,
  ],
})
export class InfraModule {}
