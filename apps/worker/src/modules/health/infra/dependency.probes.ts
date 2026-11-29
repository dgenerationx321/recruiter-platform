import { Inject, Injectable } from '@nestjs/common';
import type { HealthProbe } from '@recruit/server-core';
import type Redis from 'ioredis';
import { PrismaService, REDIS } from '../../../infra/infra.module';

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
