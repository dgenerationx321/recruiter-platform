import { DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import {
  AllExceptionsFilter,
  EnvModule,
  LoggingModule,
  RequestContextModule,
} from '@recruit/server-core';
import type { WorkerEnv } from './config/env';
import { InfraModule } from './infra/infra.module';
import { HealthModule } from './modules/health/health.module';
import { ImportsModule } from './modules/imports';
import { NotificationsModule } from './modules/notifications';
import { OutboxRelayModule } from './modules/outbox-relay';
import { ResumesModule } from './modules/resumes';
import { ScreeningModule } from './modules/screening';
import { SearchModule } from './modules/search';
import { WebhooksModule } from './modules/webhooks';
import { CalendarSyncModule } from './modules/calendar-sync';
import { QueueModule } from './queues/queue.module';

@Module({})
export class WorkerModule {
  static register(env: WorkerEnv): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        EnvModule.forRoot(env),
        LoggingModule.forRoot({ service: 'worker', level: env.LOG_LEVEL, pretty: env.LOG_PRETTY }),
        RequestContextModule,
        InfraModule,
        QueueModule,
        HealthModule,
        OutboxRelayModule,
        NotificationsModule,
        SearchModule,
        WebhooksModule,
        CalendarSyncModule,
        ResumesModule,
        ImportsModule,
        ScreeningModule,
      ],
      providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
