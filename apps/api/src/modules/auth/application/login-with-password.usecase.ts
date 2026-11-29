import { Injectable } from '@nestjs/common';
import type { LoginRequest } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { RateLimiter } from '../../../infra/rate-limiter';
import { AuditService } from '../../activity-audit';
import { RATE_LIMITS } from '../domain/auth-policy';
import { AuthErrors } from '../domain/auth-errors';
import { AuthRepository } from '../infra/auth.repository';
import { PasswordHasher } from '../infra/password-hasher';
import { PasswordStepService } from './password-step.service';
import type { AuthOutcome } from './session.service';

/** FR-PLT-01: email + password for the internal and client portals. */
@Injectable()
export class LoginWithPasswordUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly hasher: PasswordHasher,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly passwordStep: PasswordStepService,
  ) {}

  async execute(input: LoginRequest): Promise<AuthOutcome> {
    const account = `${input.portal}:${input.email}`;
    const ip = RequestContext.current()?.ip ?? 'unknown';
    const [failuresLimit, failuresWindow] = RATE_LIMITS.loginFailuresPerAccount;
    const [ipLimit, ipWindow] = RATE_LIMITS.loginAttemptsPerIp;

    const perIp = await this.limiter.hit('login_ip', ip, ipLimit, ipWindow);
    if (!perIp.allowed) throw AuthErrors.rateLimited(perIp.retryAfterSeconds);
    // Same answer whether or not the account exists, so lockouts reveal nothing.
    const failures = await this.limiter.peek('login_fail', account, failuresLimit);
    if (!failures.allowed) throw AuthErrors.accountLocked(failures.retryAfterSeconds);

    const user = await this.repository.findUserByEmail(input.portal, input.email);
    const passwordOk = await this.hasher.verify(user?.passwordHash, input.password);

    if (!user || !passwordOk || user.status !== 'active') {
      await this.limiter.hit('login_fail', account, failuresLimit, failuresWindow);
      await this.audit.record({
        action: 'auth.login.failed',
        entityType: 'user',
        entityId: user?.id ?? null,
        actorId: null,
        orgId: user?.orgId ?? null,
        after: {
          method: 'password',
          portal: input.portal,
          reason: !user
            ? 'unknown_account'
            : !passwordOk
              ? 'bad_password'
              : `status_${user.status}`,
        },
      });
      throw AuthErrors.invalidCredentials();
    }

    await this.limiter.reset('login_fail', account);
    return this.passwordStep.next(user, 'password');
  }
}
