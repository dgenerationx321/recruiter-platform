import { Client, errors } from '@elastic/elasticsearch';
import { Inject, Injectable, OnApplicationShutdown, type Provider } from '@nestjs/common';
import { ENV } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';

export const ELASTICSEARCH = Symbol('ELASTICSEARCH');

export const elasticsearchProvider: Provider = {
  provide: ELASTICSEARCH,
  inject: [ENV],
  useFactory: (env: WorkerEnv) =>
    new Client({ node: env.ELASTICSEARCH_URL, requestTimeout: 10_000, maxRetries: 2 }),
};

@Injectable()
export class ElasticsearchLifecycle implements OnApplicationShutdown {
  constructor(@Inject(ELASTICSEARCH) private readonly client: Client) {}

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }
}

export function isStatus(error: unknown, status: number): boolean {
  return error instanceof errors.ResponseError && error.statusCode === status;
}
