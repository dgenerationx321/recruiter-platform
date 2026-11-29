import { DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import {
  AllExceptionsFilter,
  EnvModule,
  LoggingModule,
  RequestContextModule,
} from '@recruit/server-core';
import type { ApiEnv } from './config/env';
import { InfraModule } from './infra/infra.module';
import { HealthModule } from './modules/health/health.module';

@Module({})
export class AppModule {
  /** The env is validated before Nest starts (see main.ts), then handed in here. */
  static register(env: ApiEnv): DynamicModule {
    return {
      module: AppModule,
      imports: [
        EnvModule.forRoot(env),
        LoggingModule.forRoot({ service: 'api', level: env.LOG_LEVEL, pretty: env.LOG_PRETTY }),
        RequestContextModule,
        InfraModule,
        HealthModule,
      ],
      providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
