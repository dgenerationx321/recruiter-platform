import { Injectable } from '@nestjs/common';
import type { ListOrgsQuery, OrgListItem, Page } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { UserDirectory } from '../../auth';
import { currentScope } from '../../iam';
import { OrganizationsRepository } from '../infra/organizations.repository';
import { toOrgListItem } from './org-mapper';
import { PeopleService } from './people.service';

/**
 * FR-ADM-01: client organizations. Account managers hold organizations.org.read with scope
 * "own" and see only the clients they manage; platform admins (scope "all") see every client.
 */
@Injectable()
export class ListOrgsUseCase {
  constructor(
    private readonly repository: OrganizationsRepository,
    private readonly people: PeopleService,
    private readonly directory: UserDirectory,
  ) {}

  async execute(query: ListOrgsQuery): Promise<Page<OrgListItem>> {
    const scope = currentScope('organizations.org.read');
    const managedBy = scope === 'all' ? undefined : RequestContext.requireActor().userId;
    const rows = await this.repository.listClients(query, managedBy);
    const page = rows.slice(0, query.limit);

    const [people, counts] = await Promise.all([
      this.people.lookup(page.map((org) => org.accountManagerId)),
      this.directory.countByOrg(page.map((org) => org.id)),
    ]);
    return {
      items: page.map((org) => toOrgListItem(org, people, counts)),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
