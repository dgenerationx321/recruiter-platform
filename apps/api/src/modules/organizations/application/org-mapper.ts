import type { BillingAddress, OrgDetail, OrgListItem, OrgStatus } from '@recruit/contracts';
import type { DirectoryUser } from '../../auth';
import type { OrgRecord } from '../infra/organizations.repository';
import { toPerson } from './people.service';

export function toOrgListItem(
  org: OrgRecord,
  people: Map<string, DirectoryUser>,
  userCounts: Map<string, number>,
): OrgListItem {
  return {
    id: org.id,
    name: org.name,
    legalName: org.legalName,
    gstin: org.gstin,
    status: org.status as OrgStatus,
    accountManager: org.accountManagerId ? toPerson(people.get(org.accountManagerId)) : null,
    userCount: userCounts.get(org.id) ?? 0,
    createdAt: org.createdAt.toISOString(),
    version: org.version,
  };
}

export function toOrgDetail(
  org: OrgRecord,
  people: Map<string, DirectoryUser>,
  userCounts: Map<string, number>,
): OrgDetail {
  return {
    ...toOrgListItem(org, people, userCounts),
    website: org.website,
    billingAddress: (org.billingAddress as BillingAddress | null) ?? null,
    updatedAt: org.updatedAt.toISOString(),
  };
}

/** Audit-friendly snapshot (no internal columns). */
export function orgSnapshot(org: OrgRecord) {
  return {
    name: org.name,
    legalName: org.legalName,
    gstin: org.gstin,
    website: org.website,
    status: org.status,
    accountManagerId: org.accountManagerId,
    billingAddress: org.billingAddress,
  };
}
