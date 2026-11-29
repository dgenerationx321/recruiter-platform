import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Client as ElasticsearchClient } from '@elastic/elasticsearch';
import { Inject, Injectable } from '@nestjs/common';
import { HealthProbe, InjectEnv } from '@recruit/server-core';
import type Redis from 'ioredis';
import type { ApiEnv } from '../../../config/env';
import { ELASTICSEARCH, OBJECT_STORAGE, REDIS } from '../../../infra/infra.module';
import { PrismaService } from '../../../infra/prisma.service';

@Injectable()
export class MysqlProbe implements HealthProbe {
  readonly key = 'mysql';
  constructor(private readonly prisma: PrismaService) {}

  async ping(): Promise<void> {
    await this.prisma.client.$queryRaw`SELECT 1`;
  }
}

@Injectable()
export class RedisProbe implements HealthProbe {
  readonly key = 'redis';
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async ping(): Promise<void> {
    await this.redis.ping();
  }
}

@Injectable()
export class ElasticsearchProbe implements HealthProbe {
  readonly key = 'elasticsearch';
  constructor(@Inject(ELASTICSEARCH) private readonly elasticsearch: ElasticsearchClient) {}

  async ping(): Promise<void> {
    await this.elasticsearch.ping();
  }
}

/** Checks that the configured bucket exists and the credentials can reach it. */
@Injectable()
export class ObjectStorageProbe implements HealthProbe {
  readonly key = 'objectStorage';
  constructor(
    @Inject(OBJECT_STORAGE) private readonly storage: S3Client,
    @InjectEnv() private readonly env: ApiEnv,
  ) {}

  async ping(): Promise<void> {
    await this.storage.send(new HeadBucketCommand({ Bucket: this.env.S3_BUCKET }));
  }
}
