import { Injectable } from '@nestjs/common';
import type { OrgAccessPolicy } from '../../auth';
import { OrganizationsRepository } from '../infra/organizations.repository';

/** Implements auth's sign-in port: users of archived or deleted organizations may not sign in. */
@Injectable()
export class OrgAccessService implements OrgAccessPolicy {
  constructor(private readonly repository: OrganizationsRepository) {}

  async canSignIn(orgId: string): Promise<boolean> {
    const org = await this.repository.findStatus(orgId);
    return Boolean(org && !org.deletedAt && org.status !== 'archived');
  }
}
