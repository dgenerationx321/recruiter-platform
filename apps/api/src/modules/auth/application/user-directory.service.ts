import { Injectable } from '@nestjs/common';
import type { PersonRef } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { AuditService } from '../../activity-audit';
import { AuthRepository } from '../infra/auth.repository';
import { SessionService } from './session.service';

export interface DirectoryUser extends PersonRef {
  userType: string;
  orgId: string | null;
  status: string;
}

/**
 * Read-only views of users and org-wide session control for other modules (organizations,
 * later jobs and teams). The users table stays owned by auth; callers use this service.
 */
@Injectable()
export class UserDirectory {
  constructor(
    private readonly repository: AuthRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async findMany(ids: string[], db?: DbClient): Promise<Map<string, DirectoryUser>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.repository.findPeople(unique, db);
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** Active people in one organization, e.g. a client's possible interviewers. */
  orgMembers(orgId: string, limit = 200): Promise<DirectoryUser[]> {
    return this.repository.findOrgPeople(orgId, limit);
  }

  /** Internal people holding any of `roleKeys` (system roles), e.g. assignable recruiters. */
  async internalWithRoles(
    roleKeys: string[],
    options: { q?: string | undefined; limit: number },
  ): Promise<(DirectoryUser & { roleKeys: string[] })[]> {
    const rows = await this.repository.findInternalByRoles(roleKeys, options.q, options.limit);
    return rows.map(({ roles, ...user }) => ({
      ...user,
      roleKeys: roles.map((r) => r.role.key),
    }));
  }

  /**
   * The email and phone a user has proved they own (by one-time code or invite link), e.g. to
   * link a candidate login to the profile our team already holds for that person.
   */
  async verifiedContact(
    userId: string,
  ): Promise<{ fullName: string | null; email: string | null; phone: string | null } | null> {
    const row = await this.repository.findVerifiedContact(userId);
    if (!row) return null;
    return {
      fullName: row.fullName,
      email: row.emailVerifiedAt ? row.email : null,
      phone: row.phoneVerifiedAt ? row.phone : null,
    };
  }

  /** IDs of the accounts that use an email, e.g. to filter the audit log by actor. */
  idsByEmail(email: string): Promise<string[]> {
    return this.repository.userIdsByEmail(email);
  }

  /**
   * DPDP erasure (FR-ADM-13): the login is anonymised and disabled, inside the caller's
   * transaction. The row stays (other records point at it) without anything that identifies
   * the person. Call `endSessions` once that transaction has committed.
   */
  async erase(userId: string, db?: DbClient): Promise<void> {
    await this.repository.anonymise(userId, db);
  }

  /** Ends every session of a user now. */
  async endSessions(userId: string, reason: string): Promise<void> {
    await this.sessions.revokeNow({ userId }, reason);
  }

  /** Number of non-deleted users per organization. */
  countByOrg(orgIds: string[]): Promise<Map<string, number>> {
    return this.repository.countUsersByOrg(orgIds);
  }

  /** Ends every session of every user in the org, e.g. when a client is archived. */
  async revokeOrgSessions(orgId: string, reason: string): Promise<number> {
    const userIds = await this.repository.userIdsInOrg(orgId);
    let total = 0;
    for (const userId of userIds) {
      total += (await this.sessions.revokeNow({ userId }, reason)).length;
    }
    if (total > 0) {
      await this.audit.record({
        action: 'auth.sessions.revoked_for_org',
        entityType: 'organization',
        entityId: orgId,
        orgId,
        after: { sessions: total, reason },
      });
    }
    return total;
  }
}
