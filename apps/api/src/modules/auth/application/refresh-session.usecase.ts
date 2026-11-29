import { Injectable } from '@nestjs/common';
import type { UserType } from '@recruit/contracts';
import { randomToken, sha256Hex } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { AuthErrors } from '../domain/auth-errors';
import { decideRefresh, nextRefreshExpiry } from '../domain/refresh-rotation';
import { AuthRepository } from '../infra/auth.repository';
import { TokenSigner } from '../infra/token-signer';
import { type IssuedSession, SessionService, toAuthenticatedUser } from './session.service';

/**
 * Exchanges a refresh token for a new access + refresh pair (rotation). Replaying a token that
 * was already rotated revokes the whole session: one of the two holders is an attacker.
 */
@Injectable()
export class RefreshSessionUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly signer: TokenSigner,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(refreshToken: string | undefined): Promise<IssuedSession> {
    if (!refreshToken) throw AuthErrors.sessionExpired();
    const now = new Date();
    const record = await this.repository.findRefreshToken(sha256Hex(refreshToken));
    const decision = decideRefresh(
      record && {
        expiresAt: record.expiresAt,
        rotatedAt: record.rotatedAt,
        session: record.session,
        userActive: record.session.user.status === 'active' && !record.session.user.deletedAt,
      },
      now,
    );

    if (decision === 'expired' || !record) throw AuthErrors.sessionExpired();
    if (decision === 'conflict') throw AuthErrors.refreshConflict();

    const { session } = record;
    const user = session.user;
    await this.sessions.assertOrgAllowsSignIn(user).catch(() => {
      throw AuthErrors.sessionExpired();
    });

    if (decision === 'reuse') {
      const revoked = await this.repository.transaction(async (tx) => {
        const ids = await this.sessions.revoke(
          { userId: user.id, sessionIds: [session.id] },
          'refresh_reuse',
          tx,
        );
        await this.audit.record(
          {
            action: 'auth.refresh.reuse_detected',
            entityType: 'session',
            entityId: session.id,
            actorId: null,
            orgId: user.orgId,
            after: { userId: user.id },
          },
          tx,
        );
        return ids;
      });
      await this.sessions.afterRevoke(revoked);
      throw AuthErrors.sessionExpired();
    }

    const nextToken = randomToken();
    const nextExpiry = nextRefreshExpiry(now, session.expiresAt);
    await this.repository.transaction(async (tx) => {
      if (!(await this.repository.markRotated(record.id, now, tx))) {
        throw AuthErrors.refreshConflict();
      }
      await tx.refreshToken.create({
        data: { sessionId: session.id, tokenHash: sha256Hex(nextToken), expiresAt: nextExpiry },
      });
      await tx.userSession.update({ where: { id: session.id }, data: { lastUsedAt: now } });
    });

    const access = await this.signer.signAccess({
      userId: user.id,
      sessionId: session.id,
      userType: user.userType as UserType,
      orgId: user.orgId,
    });
    return {
      user: toAuthenticatedUser(user),
      sessionId: session.id,
      accessToken: access.token,
      accessExpiresAt: access.expiresAt,
      refreshToken: nextToken,
      refreshExpiresAt: nextExpiry,
      csrfToken: randomToken(24),
    };
  }
}
