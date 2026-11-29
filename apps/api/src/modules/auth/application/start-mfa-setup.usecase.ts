import { Inject, Injectable } from '@nestjs/common';
import type { MfaSetupRequest, MfaSetupResponse } from '@recruit/contracts';
import type { SecretBox } from '@recruit/server-core';
import { SECRET_BOX } from '../../../infra/tokens';
import { AuthErrors } from '../domain/auth-errors';
import { AuthRepository } from '../infra/auth.repository';
import { TokenSigner } from '../infra/token-signer';
import { Totp } from '../infra/totp';

/**
 * 2FA enrolment, step 1: generate a secret for the authenticator app. It stays pending until
 * a code from it is confirmed, so an abandoned setup never locks anyone out.
 */
@Injectable()
export class StartMfaSetupUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly signer: TokenSigner,
    private readonly totp: Totp,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async execute(input: MfaSetupRequest): Promise<MfaSetupResponse> {
    const claims = await this.signer.verifyStep('mfa_setup', input.setupToken);
    if (!claims) throw AuthErrors.invalidToken();
    const user = await this.repository.findUserById(claims.userId);
    if (!user || user.status !== 'active' || user.mfaEnabledAt) throw AuthErrors.invalidToken();

    const secret = this.totp.generateSecret();
    await this.repository.db.user.update({
      where: { id: user.id },
      data: { mfaPendingEnc: this.secretBox.encrypt(secret) },
    });
    return { secret, otpauthUrl: this.totp.uri(secret, user.email ?? user.id) };
  }
}
