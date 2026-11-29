import { Client } from '@elastic/elasticsearch';
import type { estypes } from '@elastic/elasticsearch';
import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import type { JobDocument } from '../domain/job-document';
import { ELASTICSEARCH, isStatus } from './elasticsearch';

/** Bump with a new mapping; a reindex then moves the alias (docs/lld-schema.md §10.3). */
const VERSION = 'v1';

const keyword = { type: 'keyword' } as const;
const text = { type: 'text' } as const;
const textWithKeyword = {
  type: 'text',
  fields: { raw: { type: 'keyword', ignore_above: 256 } },
} as const;
const date = { type: 'date' } as const;

const MAPPINGS: estypes.MappingTypeMapping = {
  dynamic: 'strict',
  properties: {
    id: keyword,
    slug: keyword,
    title: textWithKeyword,
    description: text,
    status: keyword,
    visibility: keyword,
    source: keyword,
    workMode: keyword,
    employmentType: keyword,
    priority: keyword,
    minExpMonths: { type: 'integer' },
    maxExpMonths: { type: 'integer' },
    minCtcPaise: { type: 'long' },
    maxCtcPaise: { type: 'long' },
    openings: { type: 'integer' },
    client: { properties: { id: keyword, name: textWithKeyword } },
    skills: textWithKeyword,
    skillIds: keyword,
    mustHaveSkills: keyword,
    locations: textWithKeyword,
    locationIds: keyword,
    states: keyword,
    assigneeIds: keyword,
    closesAt: date,
    publishedAt: date,
    createdAt: date,
    updatedAt: date,
  },
};

/**
 * The jobs index. Readers use the alias; documents are versioned with the job's row version,
 * so a slow retry can never overwrite a newer document.
 */
@Injectable()
export class JobIndex implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobIndex.name);
  readonly alias: string;
  readonly index: string;
  private ready: Promise<void> | undefined;

  constructor(
    @Inject(ELASTICSEARCH) private readonly client: Client,
    @InjectEnv() env: WorkerEnv,
  ) {
    this.alias = `${env.ELASTICSEARCH_INDEX_PREFIX}jobs`;
    this.index = `${this.alias}_${VERSION}`;
  }

  onApplicationBootstrap(): void {
    // Not awaited: the worker starts even if Elasticsearch is still booting; writes retry.
    this.ensure().catch((error: Error) =>
      this.logger.warn(`Jobs index not ready yet: ${error.message}`),
    );
  }

  /** Creates the index and alias once; safe to call from several workers at the same time. */
  ensure(): Promise<void> {
    this.ready ??= this.create().catch((error: unknown) => {
      this.ready = undefined;
      throw error;
    });
    return this.ready;
  }

  async put(doc: JobDocument, version: number): Promise<'indexed' | 'stale'> {
    await this.ensure();
    try {
      await this.client.index({
        index: this.alias,
        id: doc.id,
        document: doc,
        version,
        version_type: 'external_gte',
      });
      return 'indexed';
    } catch (error) {
      if (isStatus(error, 409)) return 'stale';
      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    await this.ensure();
    try {
      await this.client.delete({ index: this.alias, id });
    } catch (error) {
      if (!isStatus(error, 404)) throw error;
    }
  }

  private async create(): Promise<void> {
    if (await this.client.indices.existsAlias({ name: this.alias })) return;
    try {
      await this.client.indices.create({
        index: this.index,
        mappings: MAPPINGS,
        aliases: { [this.alias]: {} },
      });
      this.logger.log(`Created ${this.index} behind alias ${this.alias}`);
    } catch (error) {
      if (!isStatus(error, 400)) throw error;
      // Another worker created it first (resource_already_exists); make sure the alias is there.
      await this.client.indices.putAlias({ index: this.index, name: this.alias });
    }
  }
}
