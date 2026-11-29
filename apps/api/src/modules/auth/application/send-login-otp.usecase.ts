import { Inject, Injectable } from '@nestjs/common';
import { newId, type OtpSendRequest, type OtpSendResponse } from '@recruit/contracts';
import { randomDigits, RequestContext, type SecretBox, sha256Hex } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { RateLimiter } from '../../../infra/rate-limiter';
import { SECRET_BOX } from '../../../infra/tokens';
import { SettingsService } from '../../settings';
import { OTP_POLICY, RATE_LIMITS } from '../domain/auth-policy';
import { AuthErrors } from '../domain/auth-errors';
import { normalizeDestination, resendWaitSeconds } from '../domain/one-time-code';
import { AuthRepository } from '../infra/auth.repository';

/**
 * FR-CAN-01: sends a one-time sign-in code to a candidate by SMS or email. Which channels are
 * offered is an admin setting; SMS is optional. The code is delivered by the worker through the
 * outbox, never from the request.
 */
@Injectable()
export class SendLoginOtpUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly settings: SettingsService,
    private readonly limiter: RateLimiter,
    private readonly outbox: OutboxService,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async execute(input: OtpSendRequest): Promise<OtpSendResponse> {
    const methods = await this.settings.getCandidateLogin();
    const enabled = input.channel === 'sms' ? methods.smsOtp : methods.emailOtp;
    if (!enabled) throw AuthErrors.methodDisabled();

    const target = normalizeDestination(input.channel, input.destination);
    if (!target) throw AuthErrors.invalidDestination(input.channel);

    const now = new Date();
    const last = await this.repository.latestChallenge(target, 'login_otp');
    const wait = resendWaitSeconds(last?.createdAt ?? null, now);
    if (wait > 0) throw AuthErrors.rateLimited(wait);

    const ip = RequestContext.current()?.ip ?? 'unknown';
    const [destLimit, destWindow] = RATE_LIMITS.otpPerDestination;
    const [ipLimit, ipWindow] = RATE_LIMITS.otpPerIp;
    const perIp = await this.limiter.hit('otp_ip', ip, ipLimit, ipWindow);
    if (!perIp.allowed) throw AuthErrors.rateLimited(perIp.retryAfterSeconds);
    const perDest = await this.limiter.hit(
      'otp_dest',
      `${input.channel}:${target}`,
      destLimit,
      destWindow,
    );
    if (!perDest.allowed) throw AuthErrors.rateLimited(perDest.retryAfterSeconds);

    const code = randomDigits(OTP_POLICY.length);
    const challengeId = newId();
    await this.repository.transaction(async (tx) => {
      // Only the newest code for a destination is valid.
      await tx.authChallenge.updateMany({
        where: { target, purpose: 'login_otp', consumedAt: null },
        data: { consumedAt: now, secretEnc: null },
      });
      await tx.authChallenge.create({
        data: {
          id: challengeId,
          purpose: 'login_otp',
          channel: input.channel,
          target,
          secretHash: sha256Hex(code),
          secretEnc: this.secretBox.encrypt(code),
          maxAttempts: OTP_POLICY.maxAttempts,
          expiresAt: new Date(now.getTime() + OTP_POLICY.ttlSeconds * 1000),
          ip: RequestContext.current()?.ip ?? null,
        },
      });
      await this.outbox.enqueue(tx, {
        type: 'auth.otp_requested',
        aggregateType: 'auth_challenge',
        aggregateId: challengeId,
        payload: { v: 1, challengeId },
      });
    });

    return {
      challengeId,
      expiresInSeconds: OTP_POLICY.ttlSeconds,
      resendAfterSeconds: OTP_POLICY.resendAfterSeconds,
    };
  }
}
