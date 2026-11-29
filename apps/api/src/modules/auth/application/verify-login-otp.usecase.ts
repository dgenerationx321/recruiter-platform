import { Injectable } from '@nestjs/common';
import { newId, type OtpChannel, type OtpVerifyRequest } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { safeEqualHex, sha256Hex } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { PermissionService } from '../../iam';
import { SettingsService } from '../../settings';
import { AuthErrors } from '../domain/auth-errors';
import { checkChallenge } from '../domain/one-time-code';
import { AuthRepository, type UserRecord } from '../infra/auth.repository';
import { type AuthOutcome, SessionService } from './session.service';

/**
 * FR-CAN-01: checks the one-time code and signs the candidate in, creating their account on
 * first use. Proving the code also verifies the phone or email it went to.
 */
@Injectable()
export class VerifyLoginOtpUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly settings: SettingsService,
    private readonly permissions: PermissionService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
  ) {}

  async execute(input: OtpVerifyRequest): Promise<AuthOutcome> {
    const now = new Date();
    const challenge = await this.repository.findChallenge(input.challengeId, 'login_otp');
    const state = checkChallenge(challenge, now);
    if (state === 'expired' || !challenge) throw AuthErrors.codeExpired();
    if (state === 'exhausted') throw AuthErrors.tooManyAttempts();

    // The admin may have switched the channel off since the code was sent.
    const methods = await this.settings.getCandidateLogin();
    const channel = challenge.channel as OtpChannel;
    if ((channel === 'sms' && !methods.smsOtp) || (channel === 'email' && !methods.emailOtp)) {
      throw AuthErrors.methodDisabled();
    }

    if (!safeEqualHex(challenge.secretHash, sha256Hex(input.code))) {
      await this.repository.incrementAttempts(challenge.id);
      const left = challenge.maxAttempts - challenge.attempts - 1;
      if (left <= 0) throw AuthErrors.tooManyAttempts();
      throw AuthErrors.invalidCode(left);
    }

    const session = await this.repository.transaction(async (tx) => {
      if (!(await this.repository.consumeChallenge(challenge.id, now, tx))) {
        throw AuthErrors.codeExpired();
      }
      const user = await this.findOrCreateCandidate(channel, challenge.target, now, tx);
      if (user.status !== 'active') throw AuthErrors.methodDisabled();
      return this.sessions.issue(user, channel === 'sms' ? 'otp_sms' : 'otp_email', tx);
    });
    return { kind: 'session', session };
  }

  private async findOrCreateCandidate(
    channel: OtpChannel,
    target: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<UserRecord> {
    const existing =
      channel === 'sms'
        ? await this.repository.findUserByPhone('candidate', target, tx)
        : await this.repository.findUserByEmail('candidate', target, tx);

    if (existing) {
      const verified = channel === 'sms' ? existing.phoneVerifiedAt : existing.emailVerifiedAt;
      if (verified) return existing;
      return tx.user.update({
        where: { id: existing.id },
        data: channel === 'sms' ? { phoneVerifiedAt: now } : { emailVerifiedAt: now },
      });
    }

    const id = newId();
    try {
      const user = await tx.user.create({
        data: {
          id,
          userType: 'candidate',
          status: 'active',
          ...(channel === 'sms'
            ? { phone: target, phoneVerifiedAt: now }
            : { email: target, emailVerifiedAt: now }),
        },
      });
      await this.permissions.grantSystemRole(id, 'candidate', tx);
      await this.audit.record(
        {
          action: 'auth.candidate.registered',
          entityType: 'user',
          entityId: id,
          actorId: id,
          orgId: null,
          after: { channel },
        },
        tx,
      );
      return user;
    } catch (error) {
      // Two first-time sign-ins for the same number raced; the other one created the account.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw AuthErrors.codeExpired();
      }
      throw error;
    }
  }
}
