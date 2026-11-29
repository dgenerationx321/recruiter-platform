import { Injectable } from '@nestjs/common';
import type { ListMastersQuery, MasterItem, MasterType, Page } from '@recruit/contracts';
import { MastersRepository } from '../infra/masters.repository';
import { toMasterItem } from './master-mapper';

/** Admin list of one master type, active and inactive rows alike (FR-ADM-05). */
@Injectable()
export class ListMastersUseCase {
  constructor(private readonly repository: MastersRepository) {}

  async execute(type: MasterType, query: ListMastersQuery): Promise<Page<MasterItem>> {
    const rows = await this.repository.list(type, query);
    const offset = query.cursor ?? 0;
    return {
      items: rows.slice(0, query.limit).map((row) => toMasterItem(type, row)),
      nextCursor: rows.length > query.limit ? String(offset + query.limit) : null,
    };
  }
}
