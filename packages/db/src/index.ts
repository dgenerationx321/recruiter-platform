import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { Prisma, PrismaClient } from './generated/prisma/client';

export * from './generated/prisma/client';
export { seedReferenceData, PLATFORM_ORG_NAME } from './seed/reference-data';
export type { ReferenceDataResult } from './seed/reference-data';
export { resetDatabase } from './testing/reset-database';

/** Either the root client or the client inside `$transaction(async (tx) => ...)`. */
export type DbClient = PrismaClient | Prisma.TransactionClient;

export interface CreatePrismaClientOptions {
  /** mysql://user:pass@host:3306/db?connectionLimit=10&allowPublicKeyRetrieval=true */
  url: string;
  /** Overrides `connectionLimit` from the URL. */
  connectionLimit?: number;
}

/**
 * Builds a PrismaClient on the MariaDB driver adapter (Prisma 7 talks to MySQL through it).
 * The URL is parsed here because the mariadb driver does not accept the `mysql://` scheme.
 */
export function createPrismaClient(options: CreatePrismaClientOptions): PrismaClient {
  const url = new URL(options.url);
  if (url.protocol !== 'mysql:' && url.protocol !== 'mariadb:') {
    throw new Error(`DATABASE_URL must use the mysql:// scheme, got ${url.protocol}`);
  }

  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ''),
    connectionLimit:
      options.connectionLimit ?? Number(url.searchParams.get('connectionLimit') ?? 10),
    // Needed for MySQL 8 caching_sha2_password over a non-TLS connection (local docker only).
    allowPublicKeyRetrieval: url.searchParams.get('allowPublicKeyRetrieval') === 'true',
    timezone: 'Z',
  });

  return new PrismaClient({ adapter });
}
