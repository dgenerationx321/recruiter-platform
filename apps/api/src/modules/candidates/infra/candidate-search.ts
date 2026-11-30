import { Client as ElasticsearchClient, errors } from '@elastic/elasticsearch';
import { Inject, Injectable } from '@nestjs/common';
import type { SearchCandidatesRequest } from '@recruit/contracts';
import { CANDIDATES_INDEX, InjectEnv } from '@recruit/server-core';
import type { ApiEnv } from '../../../config/env';
import { ELASTICSEARCH } from '../../../infra/infra.module';
import { candidateSearchBody, type LocationFilter } from '../domain/search-query';

export interface SearchPage {
  ids: string[];
  highlights: Map<string, string[]>;
  total: number;
  totalIsLowerBound: boolean;
}

/** Reads the `candidates` index the worker keeps in step with the database. */
@Injectable()
export class CandidateSearch {
  private readonly alias: string;

  constructor(
    @Inject(ELASTICSEARCH) private readonly client: ElasticsearchClient,
    @InjectEnv() env: ApiEnv,
  ) {
    this.alias = `${env.ELASTICSEARCH_INDEX_PREFIX}${CANDIDATES_INDEX.name}`;
  }

  async search(request: SearchCandidatesRequest, locations: LocationFilter): Promise<SearchPage> {
    try {
      const res = await this.client.search({
        index: this.alias,
        ...(candidateSearchBody(request, locations) as object),
      });
      const total = res.hits.total;
      const hits = res.hits.hits.filter((h): h is typeof h & { _id: string } => Boolean(h._id));
      return {
        ids: hits.map((h) => h._id),
        highlights: new Map(
          hits.map((h) => [
            h._id,
            Object.values(h.highlight ?? {})
              .flat()
              .slice(0, 3),
          ]),
        ),
        total: typeof total === 'number' ? total : (total?.value ?? 0),
        totalIsLowerBound: typeof total === 'object' && total.relation === 'gte',
      };
    } catch (error) {
      // Nothing has been indexed yet (a fresh install): an empty result, not an error.
      if (error instanceof errors.ResponseError && error.statusCode === 404) {
        return { ids: [], highlights: new Map(), total: 0, totalIsLowerBound: false };
      }
      throw error;
    }
  }
}
