import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { findWorkspaceRoot, loadWorkspaceEnv } from '@recruit/server-core';

/** Brings the e2e database schema up to date once per run (`prisma migrate deploy`). */
export default function globalSetup(): void {
  loadWorkspaceEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is required for e2e tests');
  if (!new URL(url).pathname.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL must point at a *_test database');
  }
  const root = findWorkspaceRoot() ?? process.cwd();
  execSync('pnpm exec prisma migrate deploy', {
    cwd: join(root, 'packages', 'db'),
    env: { ...process.env, DATABASE_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'pipe',
  });
}
