import { Inject, Injectable, Logger } from '@nestjs/common';
import type { EventType, OutboxJobData } from '@recruit/contracts';
import { InjectEnv, type SecretBox } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { PrismaService, SECRET_BOX } from '../../../infra/infra.module';
import { EmailSender } from '../infra/email.sender';
import { SMS_SENDER, type SmsSender } from '../infra/sms.sender';
import {
  inviteEmail,
  passwordResetEmail,
  signInCodeEmail,
  signInCodeSms,
} from '../templates/auth-emails';

export type AuthEvent = Extract<
  EventType,
  'auth.otp_requested' | 'iam.user_invited' | 'auth.password_reset_requested'
>;

export type DeliveryResult = 'sent' | 'skipped';

/**
 * Delivers sign-in codes, invites and password-reset links. Secrets are read (and decrypted)
 * from the challenge row at send time; a challenge that was already used, expired or replaced
 * is skipped rather than sent late.
 */
@Injectable()
export class DeliverAuthMessageUseCase {
  private readonly logger = new Logger(DeliverAuthMessageUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailSender,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  async execute(job: OutboxJobData<AuthEvent>): Promise<DeliveryResult> {
    const challenge = await this.prisma.client.authChallenge.findUnique({
      where: { id: job.payload.challengeId },
      include: { user: { select: { fullName: true, userType: true } } },
    });
    if (!challenge?.secretEnc || challenge.consumedAt || challenge.expiresAt <= new Date()) {
      this.logger.log(`Skipping ${job.eventType} ${job.payload.challengeId}: no longer valid`);
      return 'skipped';
    }
    const secret = this.secretBox.decrypt(challenge.secretEnc);
    const minutesLeft = Math.max(
      1,
      Math.round((challenge.expiresAt.getTime() - Date.now()) / 60_000),
    );
    const tags = { Event: job.eventType, Challenge: challenge.id };

    switch (job.eventType) {
      case 'auth.otp_requested':
        if (challenge.channel === 'sms') {
          await this.sms.send(challenge.target, signInCodeSms(secret, minutesLeft));
        } else {
          await this.email.send(
            challenge.target,
            signInCodeEmail({ code: secret, minutes: minutesLeft }),
            tags,
          );
        }
        return 'sent';

      case 'iam.user_invited': {
        const link = this.link(
          challenge.user?.userType,
          '/accept-invite',
          `${challenge.id}.${secret}`,
        );
        const days = Math.max(1, Math.round(minutesLeft / (60 * 24)));
        await this.email.send(
          challenge.target,
          inviteEmail({ fullName: challenge.user?.fullName ?? null, link, days }),
          tags,
        );
        return 'sent';
      }

      case 'auth.password_reset_requested': {
        const link = this.link(
          challenge.user?.userType,
          '/reset-password',
          `${challenge.id}.${secret}`,
        );
        await this.email.send(
          challenge.target,
          passwordResetEmail({ link, minutes: minutesLeft }),
          tags,
        );
        return 'sent';
      }
    }
  }

  /** Links go to the portal the user signs in to. */
  private link(userType: string | undefined, path: string, token: string): string {
    const base =
      userType === 'client'
        ? this.env.CLIENT_APP_URL
        : userType === 'candidate'
          ? this.env.CANDIDATE_APP_URL
          : this.env.INTERNAL_APP_URL;
    const url = new URL(path, base);
    url.searchParams.set('token', token);
    return url.toString();
  }
}
