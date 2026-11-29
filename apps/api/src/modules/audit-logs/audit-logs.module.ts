import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { IamModule } from '../iam';
import { AdminAuditLogsController } from './api/admin-audit-logs.controller';
import { ListAuditLogsUseCase } from './application/list-audit-logs.usecase';

/**
 * The audit log viewer. Separate from activity-audit because it needs auth's UserDirectory,
 * while auth itself depends on activity-audit to write its trail.
 */
@Module({
  imports: [ActivityAuditModule, AuthModule, IamModule],
  controllers: [AdminAuditLogsController],
  providers: [ListAuditLogsUseCase],
})
export class AuditLogsModule {}
