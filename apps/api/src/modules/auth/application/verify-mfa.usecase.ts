import { Inject, Injectable } from '@nestjs/common';
import type { MfaVerifyRequest } from '@recruit/contracts';
import type { SecretBox } from '@recruit/server-core';
import { RateLimiter } from '../../../infra/rate-limiter';
import { SECRET_BOX } from '../../../infra/tokens';
import { AuditService } from '../../activity-audit';
import { RATE_LIMITS } from '../domain/auth-policy';
import { AuthErrors } from '../domain/auth-errors';
import { AuthRepository } from '../infra/auth.repository';
import { TokenSigner } from '../infra/token-signer';
import { Totp } from '../infra/totp';
import { type AuthOutcome, SessionService } from './session.service';

/** Second factor after the password: a TOTP code from the authenticator app. */
@Injectable()
export class VerifyMfaUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly signer: TokenSigner,
    private readonly totp: Totp,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async execute(input: MfaVerifyRequest): Promise<AuthOutcome> {
    const claims = await this.signer.verifyStep('mfa_challenge', input.challengeToken);
    if (!claims) throw AuthErrors.invalidToken();

    const [limit, window] = RATE_LIMITS.mfaFailuresPerUser;
    const failures = await this.limiter.peek('mfa_fail', claims.userId, limit);
    if (!failures.allowed) throw AuthErrors.accountLocked(failures.retryAfterSeconds);

    const user = await this.repository.findUserById(claims.userId);
    if (!user || user.status !== 'active' || !user.mfaSecretEnc) throw AuthErrors.invalidToken();

    const check = this.totp.verify(
      this.secretBox.decrypt(user.mfaSecretEnc),
      input.code,
      user.mfaLastStep,
    );
    if (!check.valid || check.timeStep === undefined) {
      const hit = await this.limiter.hit('mfa_fail', user.id, limit, window);
      await this.audit.record({
        action: 'auth.mfa.failed',
        entityType: 'user',
        entityId: user.id,
        actorId: null,
        orgId: user.orgId,
      });
      throw AuthErrors.invalidCode(Math.max(limit - hit.count, 0));
    }

    const session = await this.repository.transaction(async (tx) => {
      // Conditional update: a code (time step) can be used once, even by concurrent requests.
      const claimed = await tx.user.updateMany({
        where: {
          id: user.id,
          OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: BigInt(check.timeStep as number) } }],
        },
        data: { mfaLastStep: BigInt(check.timeStep as number) },
      });
      if (claimed.count !== 1) throw AuthErrors.invalidCode();
      return this.sessions.issue(user, 'password_mfa', tx);
    });
    await this.limiter.reset('mfa_fail', user.id);
    return { kind: 'session', session };
  }
}
