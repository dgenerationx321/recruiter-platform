import { Injectable } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import type { ApiEnv } from '../../../config/env';
import type { UserRecord } from '../infra/auth.repository';
import { TokenSigner } from '../infra/token-signer';
import { type AuthOutcome, SessionService, type SignInMethod } from './session.service';

/**
 * What happens after a correct password (login or accepted invite): ask for the TOTP code,
 * force 2FA enrolment for staff and client users (NFR Security), or finish sign-in.
 */
@Injectable()
export class PasswordStepService {
  constructor(
    @InjectEnv() private readonly env: ApiEnv,
    private readonly signer: TokenSigner,
    private readonly sessions: SessionService,
  ) {}

  async next(user: UserRecord, method: SignInMethod): Promise<AuthOutcome> {
    // Refuse users of archived clients before asking for a 2FA code.
    await this.sessions.assertOrgAllowsSignIn(user);
    if (user.mfaEnabledAt && user.mfaSecretEnc) {
      const challengeToken = await this.signer.signStep('mfa_challenge', { userId: user.id });
      return { kind: 'step', result: { status: 'mfa_required', challengeToken } };
    }
    if (this.env.AUTH_MFA_REQUIRED && user.userType !== 'candidate') {
      const setupToken = await this.signer.signStep('mfa_setup', { userId: user.id });
      return { kind: 'step', result: { status: 'mfa_setup_required', setupToken } };
    }
    return { kind: 'session', session: await this.sessions.issue(user, method) };
  }
}
