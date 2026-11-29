import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseEnv } from 'node:util';

/** Walks up from `startDir` to the folder holding pnpm-workspace.yaml. */
export function findWorkspaceRoot(startDir: string = process.cwd()): string | undefined {
  let dir = startDir;
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Loads the workspace root `.env` into `target` (process.env by default) for local development.
 * Variables that are already set win, so CI and production (which have no .env file) are
 * unaffected. Assigns keys one by one rather than using process.loadEnvFile, because test
 * runners such as Jest give each test file its own copy of process.env.
 * Returns the path that was loaded, if any.
 */
export function loadWorkspaceEnv(
  startDir?: string,
  target: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const root = findWorkspaceRoot(startDir);
  if (!root) return undefined;
  const file = join(root, '.env');
  if (!existsSync(file)) return undefined;

  const values = parseEnv(readFileSync(file, 'utf8'));
  for (const [key, value] of Object.entries(values)) {
    if (target[key] === undefined && value !== undefined) target[key] = value;
  }
  return file;
}
