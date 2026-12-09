import { hash } from '@node-rs/argon2';
import { newId, type UserType } from '@recruit/contracts';
import { createPrismaClient, type PrismaClient } from '@recruit/db';
import { loadWorkspaceEnv, SecretBox } from '@recruit/server-core';
import Redis from 'ioredis';
import { generateSecret, generateSync } from 'otplib';

loadWorkspaceEnv();

export const URLS = {
  api: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000',
  candidate: process.env.CANDIDATE_APP_URL ?? 'http://localhost:3000',
  client: process.env.CLIENT_APP_URL ?? 'http://localhost:3001',
  internal: process.env.INTERNAL_APP_URL ?? 'http://localhost:3002',
  mailpit: process.env.TEST_MAILPIT_URL ?? 'http://localhost:8026',
};

export const PASSWORD = 'Browser-Test-Pass-42';

let prisma: PrismaClient | undefined;
export function db(): PrismaClient {
  prisma ??= createPrismaClient({ url: process.env.DATABASE_URL as string, connectionLimit: 2 });
  return prisma;
}

export interface StackUser {
  id: string;
  email: string;
  totpSecret: string | null;
}

/** Creates an active user straight in the database, optionally with 2FA already enrolled. */
export async function createUser(options: {
  roleKey: string;
  userType?: UserType;
  fullName?: string;
  mfa?: boolean;
  /** A specific client organization; defaults to any client (client users) or the platform. */
  orgId?: string;
}): Promise<StackUser> {
  const userType = options.userType ?? 'internal';
  const org = options.orgId
    ? { id: options.orgId }
    : userType === 'client'
      ? await db().organization.findFirstOrThrow({ where: { type: 'client' } })
      : await db().organization.findFirstOrThrow({ where: { type: 'platform' } });
  const role = await db().role.findFirstOrThrow({ where: { orgId: null, key: options.roleKey } });
  const totpSecret = options.mfa === false ? null : generateSecret();
  const box = new SecretBox(process.env.APP_ENCRYPTION_KEY as string);
  const id = newId();
  const email = `pw.${options.roleKey}.${id.slice(-6).toLowerCase()}@talentbridge.test`;
  await db().user.create({
    data: {
      id,
      orgId: org.id,
      userType,
      email,
      fullName: options.fullName ?? 'Meera Pillai',
      passwordHash: await hash(PASSWORD, { algorithm: 2 }),
      status: 'active',
      ...(totpSecret ? { mfaSecretEnc: box.encrypt(totpSecret), mfaEnabledAt: new Date() } : {}),
      roles: { create: { roleId: role.id } },
    },
  });
  return { id, email, totpSecret };
}

/** A client company straight in the database. */
export async function createClient(name: string): Promise<string> {
  const id = newId();
  await db().organization.create({ data: { id, type: 'client', name } });
  return id;
}

/** A TOTP code; `stepOffset` 1 gives the next 30 s window (codes are single-use). */
export function totp(secret: string, stepOffset = 0): string {
  return generateSync({ secret, epoch: Math.floor(Date.now() / 1000) + stepOffset * 30 });
}

/** Waits for an email to `address` in Mailpit and returns its subject. */
export async function waitForMail(address: string, timeoutMs = 20_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const res = await fetch(
      `${URLS.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`,
    );
    const body = (await res.json()) as { messages: { Subject: string }[] };
    const first = body.messages[0];
    if (first) return first.Subject;
    if (Date.now() > deadline) throw new Error(`No email for ${address}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/** Waits for an email to `address` and returns the first link in its text containing `path`. */
export async function waitForLink(
  address: string,
  path: string,
  timeoutMs = 20_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const search = await fetch(
      `${URLS.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`,
    );
    const body = (await search.json()) as { messages: { ID: string }[] };
    const first = body.messages[0];
    if (first) {
      const message = (await (
        await fetch(`${URLS.mailpit}/api/v1/message/${first.ID}`)
      ).json()) as {
        Text: string;
      };
      const link = message.Text.split(/\s+/).find(
        (part) => part.startsWith('http') && part.includes(path),
      );
      if (link) return link;
    }
    if (Date.now() > deadline) throw new Error(`No email with a ${path} link for ${address}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/** Signs in as a user that already has 2FA (password, then the current TOTP code). */
export async function signInThroughUi(
  page: import('@playwright/test').Page,
  portalUrl: string,
  user: StackUser,
  stepOffset = 0,
): Promise<void> {
  await page.goto(`${portalUrl}/login`);
  await page.getByLabel('Work email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Verification code').fill(totp(user.totpSecret as string, stepOffset));
  await page.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }).waitFor();
}

export async function setCandidateMethods(value: {
  smsOtp: boolean;
  emailOtp: boolean;
}): Promise<void> {
  await db().setting.update({
    where: { scope_key: { scope: 'platform', key: 'auth.candidate_login' } },
    data: { value },
  });
  // The API caches settings briefly; drop the cached copy so the change shows at once.
  const redis = new Redis(process.env.REDIS_URL as string);
  await redis.del('settings:platform:auth.candidate_login');
  await redis.quit();
}

/**
 * A job already live on the board, straight in the database, with the outbox event that makes
 * the worker index it (the approval flow itself is covered in jobs.spec.ts).
 */
export async function createLiveJob(options: {
  title: string;
  clientName: string;
  visibility?: 'public' | 'confidential';
  workMode?: 'onsite' | 'hybrid' | 'remote';
  skillSlug?: string;
  city?: string;
  /** A recruiter assigned to the job, so it is in their scope. */
  recruiterId?: string;
}): Promise<{ id: string; slug: string }> {
  const prismaClient = db();
  const platform = await prismaClient.organization.findFirstOrThrow({
    where: { type: 'platform' },
  });
  const clientId = await createClient(options.clientName);
  const skill = await prismaClient.skill.findFirstOrThrow({
    where: { slug: options.skillSlug ?? 'java' },
  });
  const city = await prismaClient.location.findFirstOrThrow({
    where: { name: options.city ?? 'Pune', kind: 'city' },
  });
  const id = newId();
  const slug = `${options.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${id.slice(-6).toLowerCase()}`;
  await prismaClient.$transaction([
    prismaClient.job.create({
      data: {
        id,
        orgId: platform.id,
        clientOrgId: clientId,
        source: 'internal',
        title: options.title,
        description:
          '<p>Design and build reliable backend services. You will work with product and data teams and own features end to end.</p><ul><li>5+ years of backend work</li></ul>',
        minExpMonths: 24,
        maxExpMonths: 96,
        minCtcPaise: BigInt(12 * 10_000_000),
        maxCtcPaise: BigInt(24 * 10_000_000),
        workMode: options.workMode ?? 'hybrid',
        employmentType: 'full_time',
        status: 'live',
        visibility: options.visibility ?? 'public',
        slug,
        publishedAt: new Date(),
        approvedAt: new Date(),
        skills: { create: [{ skillId: skill.id, isMustHave: true, position: 0 }] },
        locations: { create: [{ locationId: city.id, position: 0 }] },
        questions: {
          create: [{ position: 0, prompt: 'Can you join within 30 days?', type: 'yes_no' }],
        },
        ...(options.recruiterId
          ? { assignments: { create: { userId: options.recruiterId, role: 'recruiter' } } }
          : {}),
      },
    }),
    prismaClient.outboxEvent.create({
      data: {
        eventType: 'job.published',
        aggregateType: 'job',
        aggregateId: id,
        payload: { v: 1, jobId: id },
      },
    }),
  ]);
  return { id, slug };
}
