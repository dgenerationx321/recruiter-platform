import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { IamModule } from '../iam';
import { OrganizationsModule } from '../organizations';
import { ApiKeyGuard } from './api/api-key.guard';
import { ApiKeysController } from './api/api-keys.controller';
import { WebhooksController } from './api/webhooks.controller';
import { ApiKeyAuth } from './application/api-key-auth.service';
import { ApiKeysUseCase } from './application/api-keys.usecase';
import { WebhooksUseCase } from './application/webhooks.usecase';
import { ApiKeysRepository } from './infra/api-keys.repository';
import { WebhooksRepository } from './infra/webhooks.repository';

/**
 * Integrations with outside systems (FR-BD-03, FR-PLT-09): outgoing webhooks, and the keys
 * partners use on /partner/v1. The partner endpoints live with their data (leads, jobs) and
 * use `ApiKeyGuard` from here.
 */
@Module({
  imports: [IamModule, ActivityAuditModule, OrganizationsModule],
  controllers: [WebhooksController, ApiKeysController],
  providers: [
    WebhooksUseCase,
    WebhooksRepository,
    ApiKeysUseCase,
    ApiKeysRepository,
    ApiKeyAuth,
    ApiKeyGuard,
  ],
  exports: [ApiKeyAuth, ApiKeyGuard],
})
export class IntegrationsModule {}
