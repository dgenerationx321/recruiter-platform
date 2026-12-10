import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { WebhooksProcessor } from './api/webhooks.processor';
import { DeliverWebhooksUseCase } from './application/deliver-webhooks.usecase';
import { WebhookRetriesService } from './application/webhook-retries.service';
import { WebhookPayloads } from './infra/webhook-payloads';
import { WebhookRepository } from './infra/webhook-repository';
import { WebhookSender } from './infra/webhook-sender';

/** Outgoing webhooks (FR-BD-03, FR-PLT-09): build, sign, send and retry. */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.webhooks })],
  providers: [
    WebhookRepository,
    WebhookPayloads,
    WebhookSender,
    DeliverWebhooksUseCase,
    WebhookRetriesService,
    WebhooksProcessor,
  ],
  exports: [DeliverWebhooksUseCase],
})
export class WebhooksModule {}
