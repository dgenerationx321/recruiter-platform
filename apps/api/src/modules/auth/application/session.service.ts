import { Inject, Injectable, Optional } from '@nestjs/common';
import { type AuthenticatedUser, type AuthResult, newId, type UserType } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { randomToken, RequestContext, sha256Hex } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { AuthErrors } from '../domain/auth-errors';
import { SESSION_POLICY } from '../domain/auth-policy';
import { ORG_ACCESS_POLICY, type OrgAccessPolicy } from '../domain/org-access.port';
import { nextRefreshExpiry } from '../domain/refresh-rotation';
import { AuthRepository, type UserRecord } from '../infra/auth.repository';
import { RevokedSessions } from '../infra/revoked-sessions';
import { TokenSigner } from '../infra/token-signer';

/** Everything the controller needs to set the session cookies. */
export interface IssuedSession {
  user: AuthenticatedUser;
  sessionId: string;
  accessToken: string;
  accessExpiresAt: Date;
  refreshToken: string;
  refreshExpiresAt: Date;
  csrfToken: string;
}

export type SignInMethod = 'password' | 'password_mfa' | 'otp_sms' | 'otp_email' | 'invite';

/** A use case either finishes sign-in or hands back the next step (2FA). */
export type AuthOutcome =
  | { kind: 'session'; session: IssuedSession }
  | { kind: 'step'; result: Exclude<AuthResult, { status: 'authenticated' }> };

export function toAuthenticatedUser(user: UserRecord): AuthenticatedUser {
  return {
    id: user.id,
    userType: user.userType as UserType,
    orgId: user.orgId,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    mfaEnabled: user.mfaEnabledAt !== null,
  };
}

@Injectable()
export class SessionService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly signer: TokenSigner,
    private readonly revoked: RevokedSessions,
    private readonly audit: AuditService,
    @Optional() @Inject(ORG_ACCESS_POLICY) private readonly orgAccess?: OrgAccessPolicy,
  ) {}

  /** Client users of an archived organization may not sign in or refresh (FR-ADM-01). */
  async assertOrgAllowsSignIn(user: Pick<UserRecord, 'userType' | 'orgId'>): Promise<void> {
    if (user.userType !== 'client' || !user.orgId || !this.orgAccess) return;
    if (!(await this.orgAccess.canSignIn(user.orgId))) throw AuthErrors.invalidCredentials();
  }

  /** Creates a session with its first refresh token and records the sign-in. */
  async issue(user: UserRecord, method: SignInMethod, db?: DbClient): Promise<IssuedSession> {
    await this.assertOrgAllowsSignIn(user);
    const run = async (tx: DbClient): Promise<IssuedSession> => {
      const now = new Date();
      const context = RequestContext.current();
      const sessionId = newId();
      const sessionExpiresAt = new Date(now.getTime() + SESSION_POLICY.sessionMaxSeconds * 1000);
      const refreshToken = randomToken();
      const refreshExpiresAt = nextRefreshExpiry(now, sessionExpiresAt);

      await tx.userSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          userAgent: context?.userAgent ?? null,
          ip: context?.ip ?? null,
          expiresAt: sessionExpiresAt,
          refreshTokens: {
            create: { tokenHash: sha256Hex(refreshToken), expiresAt: refreshExpiresAt },
          },
        },
      });
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
      await this.audit.record(
        {
          action: 'auth.login.succeeded',
          entityType: 'user',
          entityId: user.id,
          actorId: user.id,
          orgId: user.orgId,
          after: { method, sessionId },
        },
        tx,
      );

      const access = await this.signer.signAccess({
        userId: user.id,
        sessionId,
        userType: user.userType as UserType,
        orgId: user.orgId,
      });
      return {
        user: toAuthenticatedUser({ ...user, lastLoginAt: now }),
        sessionId,
        accessToken: access.token,
        accessExpiresAt: access.expiresAt,
        refreshToken,
        refreshExpiresAt,
        csrfToken: randomToken(24),
      };
    };
    return db ? run(db) : this.repository.transaction(run);
  }

  /**
   * Revokes sessions inside the caller's transaction. Call `afterRevoke` with the result once
   * the transaction has committed so access tokens stop working immediately.
   */
  revoke(
    where: { userId: string; sessionIds?: string[] },
    reason: string,
    db: DbClient,
  ): Promise<string[]> {
    return this.repository.revokeSessions(where, reason, new Date(), db);
  }

  afterRevoke(sessionIds: string[]): Promise<void> {
    return this.revoked.add(sessionIds);
  }

  /** Revoke-and-publish in one call, for flows without their own transaction. */
  async revokeNow(
    where: { userId: string; sessionIds?: string[] },
    reason: string,
  ): Promise<string[]> {
    const ids = await this.repository.transaction((tx) => this.revoke(where, reason, tx));
    await this.afterRevoke(ids);
    return ids;
  }
}
