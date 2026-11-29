import type { PrismaClient } from '../generated/prisma/client';

/**
 * Empties every table except Prisma's migration history. For e2e tests only: refuses to run
 * unless the database name ends in `_test`.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const [row] = await prisma.$queryRaw<{ db: string }[]>`SELECT DATABASE() AS db`;
  const db = row?.db ?? '';
  if (!db.endsWith('_test')) {
    throw new Error(`resetDatabase refused: "${db}" is not a *_test database`);
  }

  const tables = await prisma.$queryRaw<{ name: string }[]>`
    SELECT TABLE_NAME AS name FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
      AND TABLE_NAME <> '_prisma_migrations'`;

  // One connection for the whole sequence: FOREIGN_KEY_CHECKS is per session. DELETE rather
  // than TRUNCATE: on small tables it is much faster (TRUNCATE recreates the table files).
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
      for (const { name } of tables) {
        await tx.$executeRawUnsafe(`DELETE FROM \`${name.replace(/`/g, '')}\``);
      }
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    },
    { timeout: 60_000 },
  );
}
