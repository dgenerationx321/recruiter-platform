import { Inject, Injectable } from '@nestjs/common';
import type { MfaConfirmRequest } from '@recruit/contracts';
import type { SecretBox } from '@recruit/server-core';
import { SECRET_BOX } from '../../../infra/tokens';
import { AuditService } from '../../activity-audit';
import { AuthErrors } from '../domain/auth-errors';
import { AuthRepository } from '../infra/auth.repository';
import { TokenSigner } from '../infra/token-signer';
import { Totp } from '../infra/totp';
import { type AuthOutcome, SessionService } from './session.service';

/** 2FA enrolment, step 2: prove the app works with one code, then sign in. */
@Injectable()
export class ConfirmMfaSetupUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly signer: TokenSigner,
    private readonly totp: Totp,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async execute(input: MfaConfirmRequest): Promise<AuthOutcome> {
    const claims = await this.signer.verifyStep('mfa_setup', input.setupToken);
    if (!claims) throw AuthErrors.invalidToken();
    const user = await this.repository.findUserById(claims.userId);
    if (!user || user.status !== 'active' || user.mfaEnabledAt || !user.mfaPendingEnc) {
      throw AuthErrors.invalidToken();
    }

    const check = this.totp.verify(this.secretBox.decrypt(user.mfaPendingEnc), input.code, null);
    if (!check.valid || check.timeStep === undefined) throw AuthErrors.invalidCode();

    const session = await this.repository.transaction(async (tx) => {
      const enabled = await tx.user.updateMany({
        where: { id: user.id, mfaEnabledAt: null, mfaPendingEnc: user.mfaPendingEnc },
        data: {
          mfaSecretEnc: user.mfaPendingEnc,
          mfaPendingEnc: null,
          mfaEnabledAt: new Date(),
          mfaLastStep: BigInt(check.timeStep as number),
          version: { increment: 1 },
        },
      });
      if (enabled.count !== 1) throw AuthErrors.invalidToken();
      await this.audit.record(
        {
          action: 'auth.mfa.enabled',
          entityType: 'user',
          entityId: user.id,
          actorId: user.id,
          orgId: user.orgId,
        },
        tx,
      );
      const fresh = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
      return this.sessions.issue(fresh, 'password_mfa', tx);
    });
    return { kind: 'session', session };
  }
}
