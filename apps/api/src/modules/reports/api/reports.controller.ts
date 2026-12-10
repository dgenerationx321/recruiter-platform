import { Controller, Get, Query } from '@nestjs/common';
import {
  type ClientDashboard,
  type ExecutiveDashboard,
  type FunnelReport,
  type InternalDashboard,
  type JobAgeingReport,
  type OfferReport,
  type ProductivityReport,
  type ReportRange,
  ReportRangeSchema,
  type SlaReport,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { DashboardsUseCase } from '../application/dashboards.usecase';
import { ExecutiveUseCase } from '../application/executive.usecase';
import { ReportsUseCase } from '../application/reports.usecase';

const range = new ZodPipe(ReportRangeSchema);

/** Reports from the catalogue (docs/prd.md §7.2), scoped to the person's jobs. */
@Controller('internal/reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsUseCase,
    private readonly executive: ExecutiveUseCase,
  ) {}

  /** Founders' view across the whole business (super admin by default). */
  @Get('executive')
  @RequirePermission('reports.executive.read', { minScope: 'all' })
  executiveDashboard(): Promise<ExecutiveDashboard> {
    return this.executive.dashboard();
  }

  @Get('funnel')
  @RequirePermission('reports.report.read')
  funnel(@Query(range) query: ReportRange): Promise<FunnelReport> {
    return this.reports.funnel(query);
  }

  @Get('productivity')
  @RequirePermission('reports.report.read')
  productivity(@Query(range) query: ReportRange): Promise<ProductivityReport> {
    return this.reports.productivity(query);
  }

  @Get('sla')
  @RequirePermission('reports.report.read')
  sla(@Query(range) query: ReportRange): Promise<SlaReport> {
    return this.reports.sla(query);
  }

  @Get('offers')
  @RequirePermission('reports.report.read')
  offers(@Query(range) query: ReportRange): Promise<OfferReport> {
    return this.reports.offers(query);
  }

  @Get('job-ageing')
  @RequirePermission('reports.report.read')
  jobAgeing(@Query(range) query: ReportRange): Promise<JobAgeingReport> {
    return this.reports.jobAgeing(query);
  }
}

/** The home pages: our team's (FR-REC-01) and the client's (FR-CLI-12). */
@Controller()
export class DashboardsController {
  constructor(private readonly dashboards: DashboardsUseCase) {}

  @Get('internal/dashboard')
  @RequirePermission('jobs.job.read')
  internal(): Promise<InternalDashboard> {
    return this.dashboards.internal();
  }

  @Get('client/dashboard')
  @RequirePermission('submissions.submission.read')
  client(): Promise<ClientDashboard> {
    return this.dashboards.client();
  }
}
