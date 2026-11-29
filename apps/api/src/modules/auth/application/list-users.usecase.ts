import { Injectable } from '@nestjs/common';
import type { ListUsersQuery, Page, UserListItem } from '@recruit/contracts';
import { PermissionService } from '../../iam';
import type { UserAudience } from '../domain/user-audience';
import { AuthRepository } from '../infra/auth.repository';
import { toUserListItem } from './user-list-item';

/** FR-ADM-03 / FR-CLI-02: users of one audience, newest first, with cursor pagination and search. */
@Injectable()
export class ListUsersUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly permissions: PermissionService,
  ) {}

  async execute(query: ListUsersQuery, audience: UserAudience): Promise<Page<UserListItem>> {
    const rows = await this.repository.listUsers(query, audience);
    const page = rows.slice(0, query.limit);
    const roles = await this.permissions.rolesFor(page.map((u) => u.id));
    return {
      items: page.map((user) => toUserListItem(user, roles.get(user.id) ?? [])),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
