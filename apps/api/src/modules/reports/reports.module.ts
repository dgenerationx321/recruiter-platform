import { Module } from '@nestjs/common';
import { AuthModule } from '../auth';
import { BillingModule } from '../billing';
import { IamModule } from '../iam';
import { JobsModule } from '../jobs';
import { MastersModule } from '../masters';
import { OrganizationsModule } from '../organizations';
import { DashboardsController, ReportsController } from './api/reports.controller';
import { DashboardsUseCase } from './application/dashboards.usecase';
import { ExecutiveUseCase } from './application/executive.usecase';
import { ReportsUseCase } from './application/reports.usecase';
import { ExecutiveRepository } from './infra/executive.repository';
import { ReportsRepository } from './infra/reports.repository';

/**
 * Reports and dashboards (FR-REC-01, FR-REC-19, FR-CLI-12). Read-only: it queries the hiring
 * tables directly for aggregates (ADR 0021) and changes nothing.
 */
@Module({
  imports: [AuthModule, IamModule, JobsModule, MastersModule, OrganizationsModule, BillingModule],
  controllers: [ReportsController, DashboardsController],
  providers: [
    ReportsRepository,
    ReportsUseCase,
    DashboardsUseCase,
    ExecutiveRepository,
    ExecutiveUseCase,
  ],
})
export class ReportsModule {}
