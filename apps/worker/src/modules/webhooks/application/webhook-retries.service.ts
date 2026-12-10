import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { DeliverWebhooksUseCase } from './deliver-webhooks.usecase';

/** Every WEBHOOK_RETRY_POLL_MS, tries again the deliveries whose wait is over. */
@Injectable()
export class WebhookRetriesService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(WebhookRetriesService.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly deliver: DeliverWebhooksUseCase,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule();
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.running;
  }

  private schedule(): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.deliver
        .sweep()
        .then((n) => {
          if (n > 0) this.logger.log(`Retried ${n} webhook deliver${n === 1 ? 'y' : 'ies'}`);
        })
        .catch((error: Error) => this.logger.error(`Webhook retry sweep failed: ${error.message}`))
        .finally(() => this.schedule());
    }, this.env.WEBHOOK_RETRY_POLL_MS);
  }
}
