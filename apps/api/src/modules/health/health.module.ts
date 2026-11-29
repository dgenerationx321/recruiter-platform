import { Module } from '@nestjs/common';
import { HealthModule as CoreHealthModule } from '@recruit/server-core';
import {
  ElasticsearchProbe,
  MysqlProbe,
  ObjectStorageProbe,
  RedisProbe,
} from './infra/dependency.probes';

/**
 * GET /health/live and GET /health/ready (NFR Availability, docs/prd.md §8).
 * The controller is shared with the worker via @recruit/server-core; this module only
 * declares what the API depends on.
 */
@Module({
  imports: [
    CoreHealthModule.register({
      probes: [MysqlProbe, RedisProbe, ElasticsearchProbe, ObjectStorageProbe],
    }),
  ],
})
export class HealthModule {}
