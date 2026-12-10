import { Injectable } from '@nestjs/common';
import { type BillingAddress, BillingAddressSchema, type OrgStatus } from '@recruit/contracts';
import { OrganizationsRepository } from '../infra/organizations.repository';

export interface ClientRef {
  id: string;
  name: string;
  status: OrgStatus;
  accountManagerId: string | null;
  deleted: boolean;
}

export interface ClientBillingInfo {
  name: string;
  legalName: string;
  gstin: string | null;
  address: BillingAddress | null;
}

/**
 * Read-only views of client organizations for other modules (jobs and, later, submissions and
 * billing). The organizations table stays owned by this module.
 */
@Injectable()
export class ClientDirectory {
  private platformId: string | undefined;

  constructor(private readonly repository: OrganizationsRepository) {}

  async find(id: string): Promise<ClientRef | null> {
    return (await this.findMany([id])).get(id) ?? null;
  }

  async findMany(ids: string[]): Promise<Map<string, ClientRef>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.repository.findClients(unique);
    return new Map(
      rows.map((row) => [
        row.id,
        {
          id: row.id,
          name: row.name,
          status: row.status as OrgStatus,
          accountManagerId: row.accountManagerId,
          deleted: row.deletedAt !== null,
        },
      ]),
    );
  }

  /** Clients a job can be raised for, by name (archived clients are left out). */
  async search(q: string | undefined, limit: number): Promise<ClientRef[]> {
    const rows = await this.repository.searchOpenClients(q, limit);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      status: row.status as OrgStatus,
      accountManagerId: row.accountManagerId,
      deleted: false,
    }));
  }

  /** Clients whose account manager is one of `userIds` (the "own"/"team" scope for jobs). */
  idsManagedBy(userIds: string[]): Promise<string[]> {
    return userIds.length === 0 ? Promise.resolve([]) : this.repository.clientIdsManagedBy(userIds);
  }

  /** Who an invoice is addressed to (FR-ADM-09); the address state is the place of supply. */
  async billingInfo(id: string): Promise<ClientBillingInfo | null> {
    const row = await this.repository.billingInfo(id);
    if (!row) return null;
    const address = BillingAddressSchema.safeParse(row.billingAddress);
    return {
      name: row.name,
      legalName: row.legalName ?? row.name,
      gstin: row.gstin,
      address: address.success ? address.data : null,
    };
  }

  /** The recruiting agency's own organization; it never changes, so it is cached. */
  async platformOrgId(): Promise<string> {
    this.platformId ??= await this.repository.platformOrgId();
    return this.platformId;
  }
}
