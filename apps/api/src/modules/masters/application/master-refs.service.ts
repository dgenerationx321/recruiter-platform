import { Injectable } from '@nestjs/common';
import { masterSlug, type MasterType } from '@recruit/contracts';
import { type MasterRecord, MastersRepository } from '../infra/masters.repository';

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
  private readonly aliasCache = new Map<
    MasterType,
    { at: number; index: Map<string, MasterRecord> }
  >();

  constructor(private readonly repository: MastersRepository) {}

  /**
   * Active masters named by these phrases (by name or another spelling), for reading what a
   * person typed. Keys are the phrases given.
   */
  async match(type: MasterType, phrases: string[]): Promise<Map<string, MasterRef>> {
    const unique = [...new Set(phrases.map((p) => p.trim().toLowerCase()).filter(Boolean))];
    if (unique.length === 0) return new Map();
    const rows = await this.repository.findActiveBySlugsOrNames(
      type,
      unique.map(masterSlug),
      unique,
    );
    const bySlug = new Map(rows.map((r) => [r.slug, r]));
    // Cities share names across states (their slugs carry the state); the first by order wins.
    const byName = new Map<string, MasterRecord>();
    for (const r of [...rows].sort((a, b) => a.sortOrder - b.sortOrder)) {
      if (!byName.has(r.name.toLowerCase())) byName.set(r.name.toLowerCase(), r);
    }
    const aliases = await this.aliasIndex(type);
    const out = new Map<string, MasterRef>();
    for (const phrase of unique) {
      const row = bySlug.get(masterSlug(phrase)) ?? byName.get(phrase) ?? aliases.get(phrase);
      if (row) out.set(phrase, toRef(row));
    }
    return out;
  }

  private async aliasIndex(type: MasterType): Promise<Map<string, MasterRecord>> {
    const cached = this.aliasCache.get(type);
    if (cached && Date.now() - cached.at < 10 * 60_000) return cached.index;
    const index = new Map<string, MasterRecord>();
    for (const row of await this.repository.findActiveWithAliases(type)) {
      const list = Array.isArray(row.aliases) ? row.aliases : [];
      for (const alias of list) {
        if (typeof alias === 'string') index.set(alias.trim().toLowerCase(), row);
      }
    }
    this.aliasCache.set(type, { at: Date.now(), index });
    return index;
  }

  async resolve(type: MasterType, ids: (string | bigint)[]): Promise<Map<string, MasterRef>> {
    const unique = [...new Set(ids.map((id) => id.toString()))];
    const rows = await this.repository.findByIds(type, unique.map(BigInt));
    return new Map(
      rows.map((row) => {
        const ref = toRef(row);
        return [ref.id, ref];
      }),
    );
  }
}

function toRef(row: MasterRecord): MasterRef {
  const ref: MasterRef = { id: row.id.toString(), name: row.name, isActive: row.isActive };
  if (row.parent) ref.hint = row.parent.name;
  if (row.kind) ref.kind = row.kind;
  if (row.category) ref.category = row.category;
  return ref;
}
