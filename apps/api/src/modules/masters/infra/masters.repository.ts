import { Injectable } from '@nestjs/common';
import type {
  ListMastersQuery,
  LocationKind,
  MasterLookupQuery,
  MasterType,
  ReasonCategory,
} from '@recruit/contracts';
import { type DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

/** The columns every master table shares, plus the location/reason-code extras. */
export interface MasterRecord {
  id: bigint;
  name: string;
  slug: string;
  aliases: Prisma.JsonValue | null;
  isActive: boolean;
  sortOrder: number;
  version: number;
  updatedAt: Date;
  kind?: string;
  parentId?: bigint | null;
  stateCode?: string | null;
  category?: string;
  parent?: { id: bigint; name: string } | null;
}

export interface MasterWrite {
  name?: string;
  slug?: string;
  aliases?: string[];
  sortOrder?: number;
  isActive?: boolean;
  kind?: LocationKind;
  parentId?: bigint;
  stateCode?: string | null;
  category?: ReasonCategory;
}

type Where = Record<string, unknown>;
type OrderBy = Record<string, 'asc' | 'desc'>[];

/** The subset of a Prisma model delegate the masters use; all seven tables satisfy it. */
interface MasterDelegate {
  findMany(args: {
    where?: Where;
    orderBy?: OrderBy;
    skip?: number;
    take?: number;
    include?: object;
  }): Promise<MasterRecord[]>;
  findFirst(args: { where: Where; include?: object }): Promise<MasterRecord | null>;
  create(args: { data: Where; include?: object }): Promise<MasterRecord>;
  updateMany(args: { where: Where; data: Where }): Promise<{ count: number }>;
}

/** Prisma generates one delegate type per model; the masters are read through one shape. */
function delegateFor(db: DbClient, type: MasterType): MasterDelegate {
  const delegates = {
    skills: db.skill,
    designations: db.designation,
    industries: db.industry,
    'functional-areas': db.functionalArea,
    locations: db.location,
    qualifications: db.qualification,
    'reason-codes': db.reasonCode,
  } satisfies Record<MasterType, unknown>;
  return delegates[type] as unknown as MasterDelegate;
}

const ORDER: OrderBy = [{ sortOrder: 'asc' }, { name: 'asc' }];

/** Locations are the only self-referencing table; include their state for display. */
const includeFor = (type: MasterType) =>
  type === 'locations' ? { include: { parent: { select: { id: true, name: true } } } } : {};

function typeFilters(query: {
  kind?: LocationKind | undefined;
  parentId?: string | undefined;
  category?: ReasonCategory | undefined;
}): Where {
  return {
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.parentId ? { parentId: BigInt(query.parentId) } : {}),
    ...(query.category ? { category: query.category } : {}),
  };
}

/** Name contains the text, or an alias equals it (aliases are stored lower case). */
const textMatch = (q: string): Where => ({
  OR: [{ name: { contains: q } }, { aliases: { array_contains: [q.toLowerCase()] } }],
});

/**
 * Master data (FR-ADM-05). These are platform-wide reference tables with no org_id: every client
 * and candidate picks from the same skills and cities (ADR 0004).
 */
@Injectable()
export class MastersRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  /** One page plus one extra row, so the caller knows whether another page exists. */
  list(type: MasterType, query: ListMastersQuery): Promise<MasterRecord[]> {
    return delegateFor(this.prisma.client, type).findMany({
      where: {
        ...typeFilters(query),
        ...(query.status === 'all' ? {} : { isActive: query.status === 'active' }),
        ...(query.q ? textMatch(query.q) : {}),
      },
      orderBy: ORDER,
      skip: query.cursor ?? 0,
      take: query.limit + 1,
      ...includeFor(type),
    });
  }

  /** Rows by id, active or not, for other modules resolving their references. */
  findByIds(type: MasterType, ids: bigint[]): Promise<MasterRecord[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return delegateFor(this.prisma.client, type).findMany({
      where: { id: { in: ids } },
      ...includeFor(type),
    });
  }

  /** Active rows by slug or name (names compare case-insensitively), for words a person typed. */
  findActiveBySlugsOrNames(
    type: MasterType,
    slugs: string[],
    names: string[],
  ): Promise<MasterRecord[]> {
    if (slugs.length === 0 && names.length === 0) return Promise.resolve([]);
    return delegateFor(this.prisma.client, type).findMany({
      where: { isActive: true, OR: [{ slug: { in: slugs } }, { name: { in: names } }] },
      ...includeFor(type),
    });
  }

  /** Active rows that have other spellings, for alias matching. */
  findActiveWithAliases(type: MasterType): Promise<MasterRecord[]> {
    return delegateFor(this.prisma.client, type).findMany({
      where: { isActive: true, NOT: { aliases: { equals: Prisma.DbNull } } },
      ...includeFor(type),
    });
  }

  find(type: MasterType, id: bigint, db: DbClient = this.prisma.client) {
    return delegateFor(db, type).findFirst({ where: { id }, ...includeFor(type) });
  }

  /** Reason code slugs are unique per category; every other table has one slug space. */
  findBySlug(
    type: MasterType,
    slug: string,
    category?: ReasonCategory,
    db: DbClient = this.prisma.client,
  ) {
    return delegateFor(db, type).findFirst({
      where: { slug, ...(type === 'reason-codes' ? { category } : {}) },
    });
  }

  create(type: MasterType, data: MasterWrite & { createdBy: string }, db: DbClient) {
    return delegateFor(db, type).create({
      data: { ...data, updatedBy: data.createdBy },
      ...includeFor(type),
    });
  }

  /** Optimistic update; false when the row changed since `version` was read. */
  async update(
    type: MasterType,
    id: bigint,
    version: number,
    data: MasterWrite & { updatedBy: string },
    db: DbClient,
  ): Promise<boolean> {
    const result = await delegateFor(db, type).updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    return result.count === 1;
  }

  /**
   * Typeahead over active rows: names starting with the text first, then other name and alias
   * matches. Cities of a deactivated state are hidden with it.
   */
  async lookup(type: MasterType, query: MasterLookupQuery): Promise<MasterRecord[]> {
    const delegate = delegateFor(this.prisma.client, type);
    const base: Where = {
      isActive: true,
      ...typeFilters(query),
      ...(type === 'locations' ? { OR: [{ parentId: null }, { parent: { isActive: true } }] } : {}),
    };
    const prefix = await delegate.findMany({
      where: { AND: [base, ...(query.q ? [{ name: { startsWith: query.q } }] : [])] },
      orderBy: ORDER,
      take: query.limit,
      ...includeFor(type),
    });
    if (!query.q || prefix.length >= query.limit) return prefix;

    const rest = await delegate.findMany({
      where: {
        AND: [base, textMatch(query.q), { id: { notIn: prefix.map((row) => row.id) } }],
      },
      orderBy: ORDER,
      take: query.limit - prefix.length,
      ...includeFor(type),
    });
    return [...prefix, ...rest];
  }
}
