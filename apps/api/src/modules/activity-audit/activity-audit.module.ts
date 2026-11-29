import { Module } from '@nestjs/common';
import { AuditService } from './application/audit.service';

/** Audit trail writer. The audit log viewer (FR-ADM-10) arrives with the admin back-office. */
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class ActivityAuditModule {}
