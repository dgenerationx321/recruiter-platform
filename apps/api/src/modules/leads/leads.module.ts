import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { IamModule } from '../iam';
import { OrganizationsModule } from '../organizations';
import { LeadsController, PublicLeadsController } from './api/leads.controller';
import { LeadsUseCase } from './application/leads.usecase';
import { LeadsRepository } from './infra/leads.repository';

/** Business development (FR-BD-01, FR-BD-02): employer leads and converting them to clients. */
@Module({
  imports: [AuthModule, IamModule, ActivityAuditModule, OrganizationsModule],
  controllers: [LeadsController, PublicLeadsController],
  providers: [LeadsUseCase, LeadsRepository],
})
export class LeadsModule {}
