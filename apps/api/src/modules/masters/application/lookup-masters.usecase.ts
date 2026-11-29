import { Injectable } from '@nestjs/common';
import type { MasterLookupQuery, MasterOption, MasterType } from '@recruit/contracts';
import { MasterLookupCache } from '../infra/master-lookup.cache';
import { MastersRepository } from '../infra/masters.repository';
import { toMasterOption } from './master-mapper';

/** Typeahead for pickers across the product (skills on a job, city on a profile, ...). */
@Injectable()
export class LookupMastersUseCase {
  constructor(
    private readonly repository: MastersRepository,
    private readonly cache: MasterLookupCache,
  ) {}

  async execute(type: MasterType, query: MasterLookupQuery): Promise<MasterOption[]> {
    const cached = await this.cache.get(type, query);
    if (cached) return cached;
    const rows = await this.repository.lookup(type, query);
    const options = rows.map((row) => toMasterOption(type, row));
    await this.cache.set(type, query, options);
    return options;
  }
}
