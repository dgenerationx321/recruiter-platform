import { Module } from '@nestjs/common';
import { AuditLogReader } from './application/audit-log-reader';
import { AuditService } from './application/audit.service';
import { AuditLogRepository } from './infra/audit-log.repository';

/** Audit trail: the append-only writer and the read side used by the viewer (FR-ADM-10). */
@Module({
  providers: [AuditService, AuditLogRepository, AuditLogReader],
  exports: [AuditService, AuditLogReader],
})
export class ActivityAuditModule {}
