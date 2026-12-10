import { DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import {
  AllExceptionsFilter,
  EnvModule,
  LoggingModule,
  RequestContextModule,
} from '@recruit/server-core';
import type { ApiEnv } from './config/env';
import { InfraModule } from './infra/infra.module';
import { ActivityAuditModule } from './modules/activity-audit';
import { AuditLogsModule } from './modules/audit-logs';
import { AuthGuard, AuthModule, CsrfGuard } from './modules/auth';
import { ApplicationsModule } from './modules/applications';
import { CandidatesModule } from './modules/candidates';
import { BillingModule } from './modules/billing';
import { CollaborationModule } from './modules/collaboration';
import { LeadsModule } from './modules/leads';
import { ExportsModule } from './modules/exports';
import { IntegrationsModule } from './modules/integrations';
import { CmsModule } from './modules/cms';
import { CalendarSyncModule } from './modules/calendar-sync';
import { ReportsModule } from './modules/reports';
import { CommunicationsModule } from './modules/communications';
import { NotificationsModule } from './modules/notifications';
import { ScreeningModule } from './modules/screening';
import { HealthModule } from './modules/health/health.module';
import { IamModule, PermissionGuard } from './modules/iam';
import { JobsModule } from './modules/jobs';
import { MastersModule } from './modules/masters';
import { OrganizationsModule } from './modules/organizations';
import { SettingsModule } from './modules/settings';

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
        ActivityAuditModule,
        IamModule,
        SettingsModule,
        AuthModule,
        OrganizationsModule,
        MastersModule,
        AuditLogsModule,
        JobsModule,
        CandidatesModule,
        ApplicationsModule,
        ScreeningModule,
        NotificationsModule,
        CommunicationsModule,
        CollaborationModule,
        ReportsModule,
        BillingModule,
        LeadsModule,
        ExportsModule,
        IntegrationsModule,
        CmsModule,
        CalendarSyncModule,
      ],
      providers: [
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        // Guards run in this order: who are you, is the request genuine, may you do this.
        { provide: APP_GUARD, useExisting: AuthGuard },
        { provide: APP_GUARD, useExisting: CsrfGuard },
        { provide: APP_GUARD, useExisting: PermissionGuard },
      ],
    };
  }
}
