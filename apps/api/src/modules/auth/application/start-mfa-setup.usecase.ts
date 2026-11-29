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

    // Idempotent: a repeated call (double click, page reload, two tabs) returns the secret that
    // is already pending instead of replacing it, so the QR code on screen always matches.
    if (user.mfaPendingEnc) {
      const pending = this.secretBox.decrypt(user.mfaPendingEnc);
      return { secret: pending, otpauthUrl: this.totp.uri(pending, user.email ?? user.id) };
    }

    const secret = this.totp.generateSecret();
    const stored = await this.repository.db.user.updateMany({
      where: { id: user.id, mfaPendingEnc: null, mfaEnabledAt: null },
      data: { mfaPendingEnc: this.secretBox.encrypt(secret) },
    });
    if (stored.count === 0) {
      // A parallel call stored its secret first; use that one.
      const current = await this.repository.findUserById(user.id);
      if (!current?.mfaPendingEnc) throw AuthErrors.invalidToken();
      const pending = this.secretBox.decrypt(current.mfaPendingEnc);
      return { secret: pending, otpauthUrl: this.totp.uri(pending, user.email ?? user.id) };
    }
    return { secret, otpauthUrl: this.totp.uri(secret, user.email ?? user.id) };
  }
}
