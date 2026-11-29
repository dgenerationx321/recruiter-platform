import { Injectable } from '@nestjs/common';
import type { ForgotPasswordRequest } from '@recruit/contracts';
import { RateLimiter } from '../../../infra/rate-limiter';
import { LINK_POLICY, RATE_LIMITS } from '../domain/auth-policy';
import { AuthRepository } from '../infra/auth.repository';
import { LinkChallengeService } from './link-challenge.service';

/**
 * Emails a password-reset link. Always looks successful to the caller (HTTP 202) so the
 * endpoint cannot be used to find out which emails have accounts.
 */
@Injectable()
export class RequestPasswordResetUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly links: LinkChallengeService,
    private readonly limiter: RateLimiter,
  ) {}

  async execute(input: ForgotPasswordRequest): Promise<void> {
    const [limit, window] = RATE_LIMITS.passwordResetPerAccount;
    const hit = await this.limiter.hit('pwreset', `${input.portal}:${input.email}`, limit, window);
    if (!hit.allowed) return;

    const user = await this.repository.findUserByEmail(input.portal, input.email);
    if (!user || user.status !== 'active' || !user.passwordHash) return;

    await this.repository.transaction((tx) =>
      this.links.create(user, 'password_reset', LINK_POLICY.passwordResetSeconds, tx),
    );
  }
}
