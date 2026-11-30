import { Client } from '@elastic/elasticsearch';
import type { estypes } from '@elastic/elasticsearch';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { WorkerEnv } from '../../../config/env';
import { isStatus } from './elasticsearch';

/**
 * An index behind an alias (docs/lld-schema.md §10.3): readers use the alias; a new mapping
 * means a new versioned index and a reindex that moves the alias. Documents carry the row's
 * version (external_gte), so a slow retry can never overwrite a newer document.
 */
export abstract class VersionedIndex<
  TDoc extends { id: string },
> implements OnApplicationBootstrap {
  private readonly logger: Logger;
  readonly alias: string;
  readonly index: string;
  private ready: Promise<void> | undefined;

  protected constructor(
    protected readonly client: Client,
    env: WorkerEnv,
    name: string,
    version: string,
    private readonly mappings: estypes.MappingTypeMapping,
  ) {
    this.alias = `${env.ELASTICSEARCH_INDEX_PREFIX}${name}`;
    this.index = `${this.alias}_${version}`;
    this.logger = new Logger(`${name}Index`);
  }

  onApplicationBootstrap(): void {
    // Not awaited: the worker starts even if Elasticsearch is still booting; writes retry.
    this.ensure().catch((error: Error) =>
      this.logger.warn(`${this.alias} index not ready yet: ${error.message}`),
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

  async put(doc: TDoc, version: number): Promise<'indexed' | 'stale'> {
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
        mappings: this.mappings,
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

export const FIELD = {
  keyword: { type: 'keyword' },
  text: { type: 'text' },
  textWithKeyword: { type: 'text', fields: { raw: { type: 'keyword', ignore_above: 256 } } },
  date: { type: 'date' },
  integer: { type: 'integer' },
  long: { type: 'long' },
} as const;
