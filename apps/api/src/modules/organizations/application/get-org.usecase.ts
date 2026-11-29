import { Injectable } from '@nestjs/common';
import type { OrgDetail } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { UserDirectory } from '../../auth';
import { currentScope } from '../../iam';
import { OrgErrors } from '../domain/org-errors';
import { OrganizationsRepository, type OrgRecord } from '../infra/organizations.repository';
import { toOrgDetail } from './org-mapper';
import { PeopleService } from './people.service';

@Injectable()
export class GetOrgUseCase {
  constructor(
    private readonly repository: OrganizationsRepository,
    private readonly people: PeopleService,
    private readonly directory: UserDirectory,
  ) {}

  /** The client org if the caller may see it (own scope: only clients they manage). */
  async load(id: string): Promise<OrgRecord> {
    const org = await this.repository.findClient(id);
    const scope =
      currentScope('organizations.org.read') ?? currentScope('organizations.org.manage');
    if (!org) throw OrgErrors.notFound();
    if (scope !== 'all' && org.accountManagerId !== RequestContext.requireActor().userId) {
      throw OrgErrors.notFound();
    }
    return org;
  }

  async execute(id: string): Promise<OrgDetail> {
    const org = await this.load(id);
    const [people, counts] = await Promise.all([
      this.people.lookup([org.accountManagerId]),
      this.directory.countByOrg([org.id]),
    ]);
    return toOrgDetail(org, people, counts);
  }
}
