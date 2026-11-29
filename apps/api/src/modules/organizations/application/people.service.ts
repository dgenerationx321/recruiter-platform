import { Injectable } from '@nestjs/common';
import type { PersonRef } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { type DirectoryUser, UserDirectory } from '../../auth';
import { PermissionService } from '../../iam';
import { OrgErrors } from '../domain/org-errors';

export function toPerson(user: DirectoryUser | undefined): PersonRef | null {
  return user ? { id: user.id, fullName: user.fullName, email: user.email } : null;
}

/** People lookups and checks shared by the org and team use cases. */
@Injectable()
export class PeopleService {
  constructor(
    private readonly directory: UserDirectory,
    private readonly permissions: PermissionService,
  ) {}

  lookup(ids: (string | null | undefined)[], db?: DbClient): Promise<Map<string, DirectoryUser>> {
    return this.directory.findMany(
      ids.filter((id): id is string => Boolean(id)),
      db,
    );
  }

  /**
   * The user must be an active (or invited) internal user holding `roleKey`, e.g. only account
   * managers can own a client and only team leads can lead a team.
   */
  async assertInternalWithRole(
    userId: string,
    roleKey: string,
    field: string,
    label: string,
  ): Promise<void> {
    const user = (await this.directory.findMany([userId])).get(userId);
    if (!user || user.userType !== 'internal' || user.status === 'disabled') {
      throw OrgErrors.notAssignable(field, `Choose an active ${label}`);
    }
    const roles = (await this.permissions.rolesFor([userId])).get(userId) ?? [];
    if (!roles.some((role) => role.key === roleKey || role.key === 'super_admin')) {
      throw OrgErrors.notAssignable(field, `${user.fullName ?? user.email} is not a ${label}`);
    }
  }

  /** Team members must be active or invited internal users. */
  async assertInternalUsers(userIds: string[], field: string): Promise<void> {
    const found = await this.directory.findMany(userIds);
    const bad = userIds.filter((id) => {
      const user = found.get(id);
      return !user || user.userType !== 'internal' || user.status === 'disabled';
    });
    if (bad.length > 0) {
      throw OrgErrors.notAssignable(field, 'Some selected people cannot join a team');
    }
  }
}
