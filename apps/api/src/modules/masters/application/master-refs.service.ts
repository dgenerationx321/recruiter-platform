import { Injectable } from '@nestjs/common';
import type { MasterType } from '@recruit/contracts';
import { MastersRepository } from '../infra/masters.repository';

export interface MasterRef {
  id: string;
  name: string;
  isActive: boolean;
  /** The state of a city. */
  hint?: string;
  kind?: string;
  category?: string;
}

/** Resolves master ids for other modules (jobs, candidates), active or not. */
@Injectable()
export class MasterRefs {
  constructor(private readonly repository: MastersRepository) {}

  async resolve(type: MasterType, ids: (string | bigint)[]): Promise<Map<string, MasterRef>> {
    const unique = [...new Set(ids.map((id) => id.toString()))];
    const rows = await this.repository.findByIds(type, unique.map(BigInt));
    return new Map(
      rows.map((row) => {
        const ref: MasterRef = { id: row.id.toString(), name: row.name, isActive: row.isActive };
        if (row.parent) ref.hint = row.parent.name;
        if (row.kind) ref.kind = row.kind;
        if (row.category) ref.category = row.category;
        return [ref.id, ref];
      }),
    );
  }
}
