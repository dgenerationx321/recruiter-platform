// Seed entry point: `pnpm db:seed`. Idempotent; safe to re-run.
//  1. Reference data (always): platform org, permission catalogue, system roles, default settings.
//  2. Bootstrap super admin (any environment) when SEED_SUPER_ADMIN_EMAIL and
//     SEED_SUPER_ADMIN_PASSWORD are set. 2FA setup is forced on first login.
//  3. Demo users (development only): one per role, sharing SEED_DEMO_PASSWORD.
import { hash } from '@node-rs/argon2';
import { newId, type UserType } from '@recruit/contracts';
import { createPrismaClient, type PrismaClient, seedReferenceData } from '../src';

const ARGON2_OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

interface SeedUser {
  email: string;
  fullName: string;
  userType: UserType;
  orgId: string;
  roleKey: string;
}

async function upsertUser(
  prisma: PrismaClient,
  user: SeedUser,
  password: string,
): Promise<'created' | 'exists'> {
  const existing = await prisma.user.findUnique({
    where: { userType_email: { userType: user.userType, email: user.email } },
  });
  if (existing) return 'exists';

  const role = await prisma.role.findFirst({ where: { orgId: null, key: user.roleKey } });
  if (!role) throw new Error(`System role ${user.roleKey} is missing; reference data not seeded?`);

  await prisma.user.create({
    data: {
      id: newId(),
      orgId: user.orgId,
      userType: user.userType,
      email: user.email,
      emailVerifiedAt: new Date(),
      fullName: user.fullName,
      passwordHash: await hash(password, ARGON2_OPTIONS),
      status: 'active',
      roles: { create: { roleId: role.id } },
    },
  });
  return 'created';
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const prisma = createPrismaClient({ url, connectionLimit: 2 });

  try {
    const reference = await seedReferenceData(prisma);
    console.warn(
      `Reference data: platform org ${reference.platformOrgId}, ${reference.permissions} permissions, ${reference.roles} system roles.`,
    );

    const adminEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD;
    if (adminEmail && adminPassword) {
      const result = await upsertUser(
        prisma,
        {
          email: adminEmail,
          fullName: 'Super Admin',
          userType: 'internal',
          orgId: reference.platformOrgId,
          roleKey: 'super_admin',
        },
        adminPassword,
      );
      console.warn(`Super admin ${adminEmail}: ${result}.`);
    }

    if (process.env.NODE_ENV === 'production') return;

    const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'Recruit@2026!';
    let client = await prisma.organization.findFirst({
      where: { type: 'client', name: 'Acme Technologies (demo)' },
    });
    client ??= await prisma.organization.create({
      data: { id: newId(), type: 'client', name: 'Acme Technologies (demo)' },
    });

    const internal = (key: string, email: string, fullName: string): SeedUser => ({
      email,
      fullName,
      userType: 'internal',
      orgId: reference.platformOrgId,
      roleKey: key,
    });
    const clientUser = (key: string, email: string, fullName: string): SeedUser => ({
      email,
      fullName,
      userType: 'client',
      orgId: client.id,
      roleKey: key,
    });

    const demoUsers: SeedUser[] = [
      internal('super_admin', 'admin@talentbridge.test', 'Aarav Mehta'),
      internal('team_lead', 'lead@talentbridge.test', 'Neha Kapoor'),
      internal('recruiter', 'recruiter@talentbridge.test', 'Rohan Iyer'),
      internal('screener', 'screener@talentbridge.test', 'Priya Nair'),
      internal('account_manager', 'kam@talentbridge.test', 'Vikram Singh'),
      internal('bd', 'bd@talentbridge.test', 'Sana Qureshi'),
      internal('finance', 'finance@talentbridge.test', 'Kunal Shah'),
      clientUser('client_admin', 'hr@acme.test', 'Amit Verma'),
      clientUser('hiring_manager', 'manager@acme.test', 'Divya Rao'),
      clientUser('interviewer', 'interviewer@acme.test', 'Arjun Das'),
    ];

    let created = 0;
    for (const user of demoUsers) {
      if ((await upsertUser(prisma, user, demoPassword)) === 'created') created++;
    }
    console.warn(
      `Demo users: ${created} created, ${demoUsers.length - created} already present. ` +
        `Password: ${process.env.SEED_DEMO_PASSWORD ? '(SEED_DEMO_PASSWORD)' : demoPassword}. ` +
        'Each sets up 2FA on first login.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
