import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { IamModule } from '../iam';
import { OrganizationsModule } from '../organizations';
import { LeadsController, PublicLeadsController } from './api/leads.controller';
import { PartnerLeadsController } from './api/partner-leads.controller';
import { PartnerLeadsUseCase } from './application/partner-leads.usecase';
import { IntegrationsModule } from '../integrations';
import { LeadsUseCase } from './application/leads.usecase';
import { LeadsRepository } from './infra/leads.repository';

/** Business development (FR-BD-01, FR-BD-02): employer leads and converting them to clients. */
@Module({
  imports: [AuthModule, IamModule, ActivityAuditModule, OrganizationsModule, IntegrationsModule],
  controllers: [LeadsController, PublicLeadsController, PartnerLeadsController],
  providers: [LeadsUseCase, PartnerLeadsUseCase, LeadsRepository],
})
export class LeadsModule {}
