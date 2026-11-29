import { Controller, Get, Query } from '@nestjs/common';
import {
  type AuditLogItem,
  type ListAuditLogsQuery,
  ListAuditLogsQuerySchema,
  type Page,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ListAuditLogsUseCase } from '../application/list-audit-logs.usecase';

/**
 * Audit log viewer (FR-ADM-10). Platform-wide only for now; the team-scoped view for team leads
 * comes with the recruitment modules whose records it would cover.
 */
@Controller('admin/audit-logs')
export class AdminAuditLogsController {
  constructor(private readonly listAuditLogs: ListAuditLogsUseCase) {}

  @Get()
  @RequirePermission('audit.log.read', { minScope: 'all' })
  list(
    @Query(new ZodPipe(ListAuditLogsQuerySchema)) query: ListAuditLogsQuery,
  ): Promise<Page<AuditLogItem>> {
    return this.listAuditLogs.execute(query);
  }
}
