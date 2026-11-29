import type { NestExpressApplication } from '@nestjs/platform-express';
import { newId, type UserType } from '@recruit/contracts';
import {
  createPrismaClient,
  type PrismaClient,
  resetDatabase,
  seedReferenceData,
} from '@recruit/db';
import { SecretBox } from '@recruit/server-core';
import { hash } from '@node-rs/argon2';
import Redis from 'ioredis';
import { generateSecret, generateSync } from 'otplib';
import request from 'supertest';
import { createTestApp } from '../create-test-app';
import { CookieJar } from './cookie-jar';

export const TEST_PASSWORD = 'Correct-Horse-42';

export interface TestUser {
  id: string;
  email: string;
  password: string;
  totpSecret: string | null;
  userType: UserType;
  orgId: string | null;
}

/** Everything an e2e suite needs: the app, direct DB/Redis access and user factories. */
export class TestContext {
  app!: NestExpressApplication;
  prisma!: PrismaClient;
  redis!: Redis;
  secretBox!: SecretBox;
  platformOrgId!: string;

  static async create(): Promise<TestContext> {
    const ctx = new TestContext();
    ctx.prisma = createPrismaClient({
      url: process.env.DATABASE_URL as string,
      connectionLimit: 3,
    });
    ctx.redis = new Redis(process.env.REDIS_URL as string);
    ctx.secretBox = new SecretBox(process.env.APP_ENCRYPTION_KEY as string);
    await resetDatabase(ctx.prisma);
    await ctx.redis.flushdb();
    ctx.platformOrgId = (await seedReferenceData(ctx.prisma)).platformOrgId;
    ctx.app = await createTestApp();
    return ctx;
  }

  async close(): Promise<void> {
    await this.app.close();
    await this.prisma.$disconnect();
    await this.redis.quit();
  }

  http() {
    return request(this.app.getHttpServer());
  }

  /** Creates an active user directly in the DB, optionally with 2FA already enrolled. */
  async createUser(options: {
    roleKey: string;
    userType?: UserType;
    email?: string;
    orgId?: string | null;
    mfa?: boolean;
    status?: string;
  }): Promise<TestUser> {
    const userType = options.userType ?? 'internal';
    const email =
      options.email ?? `${options.roleKey}.${newId().slice(-6).toLowerCase()}@test.local`;
    const orgId = options.orgId !== undefined ? options.orgId : this.platformOrgId;
    const totpSecret = options.mfa === false ? null : generateSecret();
    const role = await this.prisma.role.findFirstOrThrow({
      where: { orgId: null, key: options.roleKey },
    });
    const id = newId();
    await this.prisma.user.create({
      data: {
        id,
        userType,
        orgId,
        email,
        fullName: `Test ${options.roleKey}`,
        passwordHash: await hash(TEST_PASSWORD, { algorithm: 2 }),
        status: options.status ?? 'active',
        ...(totpSecret
          ? { mfaSecretEnc: this.secretBox.encrypt(totpSecret), mfaEnabledAt: new Date() }
          : {}),
        roles: { create: { roleId: role.id } },
      },
    });
    return { id, email, password: TEST_PASSWORD, totpSecret, userType, orgId };
  }

  /** Signs in through the real endpoints (password, then TOTP) and returns the cookie jar. */
  async signIn(user: TestUser, portal: 'internal' | 'client' = 'internal'): Promise<CookieJar> {
    const jar = new CookieJar();
    const login = await this.http()
      .post('/auth/login')
      .send({ portal, email: user.email, password: user.password });
    if (login.body.status !== 'mfa_required' || !user.totpSecret) {
      throw new Error(`Unexpected login result: ${JSON.stringify(login.body)}`);
    }
    const verify = await this.http()
      .post('/auth/mfa/verify')
      .send({ challengeToken: login.body.challengeToken, code: totp(user.totpSecret) });
    if (verify.status !== 200) throw new Error(`MFA failed: ${JSON.stringify(verify.body)}`);
    return jar.store(verify);
  }

  /** Signs a candidate in (or up) by email one-time code and returns the cookie jar. */
  async signInCandidate(email: string): Promise<{ jar: CookieJar; userId: string }> {
    const sent = await this.http()
      .post('/public/auth/otp/send')
      .send({ channel: 'email', destination: email });
    if (sent.status !== 202) throw new Error(`OTP send failed: ${JSON.stringify(sent.body)}`);
    const verify = await this.http()
      .post('/public/auth/otp/verify')
      .send({
        challengeId: sent.body.challengeId,
        code: await this.challengeSecret(sent.body.challengeId as string),
      });
    if (verify.status !== 200) throw new Error(`OTP verify failed: ${JSON.stringify(verify.body)}`);
    return { jar: new CookieJar().store(verify), userId: verify.body.user.id as string };
  }

  /** The plaintext secret of a challenge, as the worker would read it to send it. */
  async challengeSecret(challengeId: string): Promise<string> {
    const challenge = await this.prisma.authChallenge.findUniqueOrThrow({
      where: { id: challengeId },
    });
    if (!challenge.secretEnc) throw new Error('Challenge has no deliverable secret');
    return this.secretBox.decrypt(challenge.secretEnc);
  }

  /** The emailed link token for the newest challenge of a user. */
  async linkToken(userId: string, purpose: 'invite' | 'password_reset'): Promise<string> {
    const challenge = await this.prisma.authChallenge.findFirstOrThrow({
      where: { userId, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return `${challenge.id}.${await this.challengeSecret(challenge.id)}`;
  }
}

/**
 * A valid TOTP code. `stepOffset` picks a neighbouring 30 s step: codes are single-use, so a
 * second sign-in inside the same step needs the next one (still inside the accepted window).
 */
export function totp(secret: string, stepOffset = 0): string {
  return generateSync({ secret, epoch: Math.floor(Date.now() / 1000) + stepOffset * 30 });
}
