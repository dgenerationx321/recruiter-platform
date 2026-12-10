import { Injectable } from '@nestjs/common';
import type { ListOrgsQuery } from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type OrgRecord = Prisma.OrganizationGetPayload<object>;

@Injectable()
export class OrganizationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  /**
   * Client organizations, newest first. `managedBy` narrows to one account manager's clients
   * (the "own" scope). Fetches limit + 1 to tell whether more exist.
   */
  listClients(query: ListOrgsQuery, managedBy?: string) {
    return this.db.organization.findMany({
      where: {
        type: 'client',
        deletedAt: null,
        ...(query.status ? { status: query.status } : {}),
        ...(query.accountManagerId ? { accountManagerId: query.accountManagerId } : {}),
        ...(managedBy ? { accountManagerId: managedBy } : {}),
        ...(query.q
          ? {
              OR: [
                { name: { contains: query.q } },
                { legalName: { contains: query.q } },
                { gstin: { contains: query.q.toUpperCase() } },
              ],
            }
          : {}),
        ...(query.cursor ? { id: { lt: query.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
  }

  findClient(id: string, db: DbClient = this.db) {
    return db.organization.findFirst({ where: { id, type: 'client', deletedAt: null } });
  }

  findClients(ids: string[]) {
    return this.db.organization.findMany({
      where: { id: { in: ids }, type: 'client' },
      select: { id: true, name: true, status: true, accountManagerId: true, deletedAt: true },
    });
  }

  /** What an invoice prints about the client. */
  billingInfo(id: string) {
    return this.db.organization.findFirst({
      where: { id, type: 'client' },
      select: { name: true, legalName: true, gstin: true, billingAddress: true },
    });
  }

  /** Clients that can take new jobs (not archived), by name, for pickers. */
  searchOpenClients(q: string | undefined, limit: number) {
    return this.db.organization.findMany({
      where: {
        type: 'client',
        deletedAt: null,
        status: { not: 'archived' },
        ...(q ? { name: { contains: q } } : {}),
      },
      select: { id: true, name: true, status: true, accountManagerId: true, deletedAt: true },
      orderBy: { name: 'asc' },
      take: limit,
    });
  }

  async clientIdsManagedBy(userIds: string[]): Promise<string[]> {
    const rows = await this.db.organization.findMany({
      where: { type: 'client', deletedAt: null, accountManagerId: { in: userIds } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async platformOrgId(): Promise<string> {
    const org = await this.db.organization.findFirstOrThrow({
      where: { type: 'platform', deletedAt: null },
      select: { id: true },
    });
    return org.id;
  }

  findStatus(id: string) {
    return this.db.organization.findUnique({
      where: { id },
      select: { status: true, deletedAt: true },
    });
  }

  findByGstin(gstin: string, db: DbClient = this.db) {
    return db.organization.findFirst({ where: { gstin, deletedAt: null }, select: { id: true } });
  }

  /** Applies `data` only if the row still has `version`; false when someone else changed it. */
  async updateIfVersion(
    id: string,
    version: number,
    data: Prisma.OrganizationUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const result = await db.organization.updateMany({
      where: { id, version, type: 'client', deletedAt: null },
      data: { ...data, version: { increment: 1 } },
    });
    return result.count === 1;
  }
}
