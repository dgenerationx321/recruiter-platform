import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findWorkspaceRoot, loadWorkspaceEnv } from './load-env';

describe('loadWorkspaceEnv', () => {
  let root: string;
  let nested: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'recruit-env-'));
    nested = join(root, 'apps', 'api');
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('finds the workspace root from a nested folder', () => {
    expect(findWorkspaceRoot(nested)).toBe(root);
  });

  it('loads .env without overriding variables that are already set', () => {
    writeFileSync(join(root, '.env'), 'A=from-file\nB=from-file\n# comment\nC="quoted value"\n');
    const target: NodeJS.ProcessEnv = { B: 'from-env' };

    expect(loadWorkspaceEnv(nested, target)).toBe(join(root, '.env'));
    expect(target).toEqual({ A: 'from-file', B: 'from-env', C: 'quoted value' });
  });

  it('does nothing when there is no .env (CI, production)', () => {
    const target: NodeJS.ProcessEnv = {};
    expect(loadWorkspaceEnv(nested, target)).toBeUndefined();
    expect(target).toEqual({});
  });
});
