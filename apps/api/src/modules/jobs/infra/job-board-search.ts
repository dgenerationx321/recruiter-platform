import { Client as ElasticsearchClient, errors } from '@elastic/elasticsearch';
import { Inject, Injectable } from '@nestjs/common';
import type { JobBoardQuery } from '@recruit/contracts';
import { InjectEnv, JOBS_INDEX } from '@recruit/server-core';
import type { ApiEnv } from '../../../config/env';
import { ELASTICSEARCH } from '../../../infra/infra.module';
import { jobBoardSearchBody, type RecommendInput, recommendBody } from '../domain/job-board-query';

export interface JobBoardPage {
  ids: string[];
  total: number;
}

/** Reads the `jobs` index the worker keeps in step with the database. */
@Injectable()
export class JobBoardSearch {
  private readonly alias: string;

  constructor(
    @Inject(ELASTICSEARCH) private readonly client: ElasticsearchClient,
    @InjectEnv() env: ApiEnv,
  ) {
    this.alias = `${env.ELASTICSEARCH_INDEX_PREFIX}${JOBS_INDEX.name}`;
  }

  async search(query: JobBoardQuery): Promise<JobBoardPage> {
    try {
      const res = await this.client.search({
        index: this.alias,
        ...(jobBoardSearchBody(query) as object),
      });
      const total = res.hits.total;
      return {
        ids: res.hits.hits.flatMap((h) => (h._id ? [h._id] : [])),
        total: typeof total === 'number' ? total : (total?.value ?? 0),
      };
    } catch (error) {
      // Nothing indexed yet (a fresh install): an empty board, not an error.
      if (error instanceof errors.ResponseError && error.statusCode === 404) {
        return { ids: [], total: 0 };
      }
      throw error;
    }
  }

  async recommend(input: RecommendInput): Promise<string[]> {
    try {
      const res = await this.client.search({
        index: this.alias,
        ...(recommendBody(input) as object),
      });
      return res.hits.hits.flatMap((h) => (h._id ? [h._id] : []));
    } catch (error) {
      if (error instanceof errors.ResponseError && error.statusCode === 404) return [];
      throw error;
    }
  }
}
