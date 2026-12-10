import { Client as ElasticsearchClient, errors } from '@elastic/elasticsearch';
import { Inject, Injectable } from '@nestjs/common';
import { CANDIDATES_INDEX, InjectEnv } from '@recruit/server-core';
import type { ApiEnv } from '../../../config/env';
import { ELASTICSEARCH } from '../../../infra/infra.module';

/** What a job asks for, as the matcher needs it. */
export interface MatchQuery {
  title: string;
  text: string;
  minExpMonths: number | null;
  maxExpMonths: number | null;
  skills: { id: string; mustHave: boolean }[];
  locationIds: string[];
  exclude: string[];
  limit: number;
}

/** Elasticsearch body for "best candidates in the database for this job" (FR-REC-06). */
export function matchBody(q: MatchQuery): Record<string, unknown> {
  const should: unknown[] = [
    // Each skill counts on its own; must-haves weigh double.
    ...q.skills.map((s) => ({
      term: { skillIds: { value: s.id, boost: s.mustHave ? 3 : 1.5 } },
    })),
    {
      multi_match: {
        query: q.title,
        fields: ['currentTitle^3', 'titles^2', 'headline'],
        boost: 2,
      },
    },
  ];
  if (q.text) should.push({ match: { resumeText: { query: q.text, boost: 0.3 } } });
  if (q.minExpMonths !== null || q.maxExpMonths !== null) {
    should.push({
      range: {
        totalExpMonths: {
          ...(q.minExpMonths !== null ? { gte: q.minExpMonths } : {}),
          ...(q.maxExpMonths !== null ? { lte: q.maxExpMonths } : {}),
          boost: 2,
        },
      },
    });
  }
  if (q.locationIds.length > 0) {
    should.push({ terms: { locationIds: q.locationIds, boost: 1 } });
  }
  return {
    size: q.limit,
    track_total_hits: false,
    _source: false,
    query: {
      bool: {
        should,
        minimum_should_match: 1,
        ...(q.exclude.length > 0 ? { must_not: [{ ids: { values: q.exclude } }] } : {}),
      },
    },
  };
}

/** Ranks indexed candidates against a job; scores are relative within one result. */
@Injectable()
export class CandidateMatcher {
  private readonly alias: string;

  constructor(
    @Inject(ELASTICSEARCH) private readonly client: ElasticsearchClient,
    @InjectEnv() env: ApiEnv,
  ) {
    this.alias = `${env.ELASTICSEARCH_INDEX_PREFIX}${CANDIDATES_INDEX.name}`;
  }

  async match(q: MatchQuery): Promise<{ id: string; score: number }[]> {
    try {
      const res = await this.client.search({ index: this.alias, ...(matchBody(q) as object) });
      return res.hits.hits.flatMap((h) => (h._id ? [{ id: h._id, score: h._score ?? 0 }] : []));
    } catch (error) {
      if (error instanceof errors.ResponseError && error.statusCode === 404) return [];
      throw error;
    }
  }
}
