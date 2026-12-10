import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { IamModule } from '../iam';
import { OrganizationsModule } from '../organizations';
import { WebhooksController } from './api/webhooks.controller';
import { WebhooksUseCase } from './application/webhooks.usecase';
import { WebhooksRepository } from './infra/webhooks.repository';

/** Integrations with outside systems (FR-BD-03, FR-PLT-09): outgoing webhooks. */
@Module({
  imports: [IamModule, ActivityAuditModule, OrganizationsModule],
  controllers: [WebhooksController],
  providers: [WebhooksUseCase, WebhooksRepository],
})
export class IntegrationsModule {}
