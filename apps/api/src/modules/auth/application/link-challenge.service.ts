import { Inject, Injectable } from '@nestjs/common';
import { type EventType, newId } from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import {
  randomToken,
  RequestContext,
  type SecretBox,
  safeEqualHex,
  sha256Hex,
} from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { SECRET_BOX } from '../../../infra/tokens';
import { AuthErrors } from '../domain/auth-errors';
import { parseLinkToken } from '../domain/one-time-code';
import { AuthRepository, type UserRecord } from '../infra/auth.repository';

export type LinkPurpose = 'invite' | 'password_reset';

const EVENT_FOR: Record<LinkPurpose, EventType> = {
  invite: 'iam.user_invited',
  password_reset: 'auth.password_reset_requested',
};

/**
 * Emailed links (invites, password resets). The link token is `<challengeId>.<secret>`; only a
 * hash of the secret is kept for checking, plus an encrypted copy the worker uses to build the
 * email and which is wiped on use. Creating a new link voids the user's older ones.
 */
@Injectable()
export class LinkChallengeService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly outbox: OutboxService,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async create(
    user: Pick<UserRecord, 'id' | 'email'>,
    purpose: LinkPurpose,
    ttlSeconds: number,
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    if (!user.email) throw new Error(`User ${user.id} has no email for a ${purpose} link`);
    const now = new Date();
    const id = newId();
    const secret = randomToken();
    await this.repository.voidOpenChallenges(user.id, purpose, now, tx);
    await tx.authChallenge.create({
      data: {
        id,
        purpose,
        channel: 'email',
        target: user.email,
        userId: user.id,
        secretHash: sha256Hex(secret),
        secretEnc: this.secretBox.encrypt(secret),
        maxAttempts: 1,
        expiresAt: new Date(now.getTime() + ttlSeconds * 1000),
        ip: RequestContext.current()?.ip ?? null,
      },
    });
    await this.outbox.enqueue(tx, {
      type: EVENT_FOR[purpose],
      aggregateType: 'auth_challenge',
      aggregateId: id,
      payload: { v: 1, challengeId: id },
    });
    return id;
  }

  /**
   * Validates a link token and consumes it inside `tx`. Returns the user it belongs to.
   * Any problem (unknown, used, expired, wrong secret) is the same INVALID_TOKEN error.
   */
  async consume(
    token: string,
    purpose: LinkPurpose,
    tx: Prisma.TransactionClient,
  ): Promise<UserRecord> {
    const parts = parseLinkToken(token);
    if (!parts) throw AuthErrors.invalidToken();
    const now = new Date();
    const challenge = await this.repository.findChallenge(parts.challengeId, purpose, tx);
    if (
      !challenge?.userId ||
      challenge.consumedAt ||
      challenge.expiresAt <= now ||
      !safeEqualHex(challenge.secretHash, sha256Hex(parts.secret))
    ) {
      throw AuthErrors.invalidToken();
    }
    if (!(await this.repository.consumeChallenge(challenge.id, now, tx))) {
      throw AuthErrors.invalidToken();
    }
    const user = await this.repository.findUserById(challenge.userId, tx);
    if (!user) throw AuthErrors.invalidToken();
    return user;
  }
}
