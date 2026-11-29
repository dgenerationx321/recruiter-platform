import { Module } from '@nestjs/common';
import { HealthModule as CoreHealthModule } from '@recruit/server-core';
import { MysqlProbe, RedisProbe } from './infra/dependency.probes';

/** The worker needs MySQL (outbox, job data) and Redis (BullMQ) to be ready. */
@Module({
  imports: [CoreHealthModule.register({ probes: [MysqlProbe, RedisProbe] })],
})
export class HealthModule {}
