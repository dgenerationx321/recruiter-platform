import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

/** Baseline security headers for every page (NFR Security). CSP is added per app with nonces later. */
export const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

/**
 * NEXT_PUBLIC_* values from the real environment, falling back to the workspace root .env.
 * Next only reads .env files in the app folder and resets process.env in its build workers,
 * so these are handed to Next through `config.env`, which it inlines at build time.
 * @param {string} workspaceRoot
 * @returns {Record<string, string>}
 */
export function publicEnvFromWorkspace(workspaceRoot) {
  const file = path.join(workspaceRoot, '.env');
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  /** @type {Record<string, string>} */
  const result = {};
  for (const source of [fromFile, process.env]) {
    for (const [key, value] of Object.entries(source)) {
      if (key.startsWith('NEXT_PUBLIC_') && value !== undefined) result[key] = value;
    }
  }
  return result;
}

/**
 * Shared Next.js config: workspace env, the shared UI package, security headers and a
 * standalone build for Docker images.
 * @param {{ appDir: string }} options  the app folder (Next runs with it as the working directory)
 * @returns {import('next').NextConfig}
 */
export function createNextConfig({ appDir }) {
  const workspaceRoot = path.resolve(appDir, '../..');

  return {
    reactStrictMode: true,
    poweredByHeader: false,
    output: 'standalone',
    outputFileTracingRoot: workspaceRoot,
    turbopack: { root: workspaceRoot },
    transpilePackages: [
      '@recruit/ui',
      '@recruit/auth-ui',
      '@recruit/auth-client',
      '@recruit/admin-ui',
      '@recruit/jobs-ui',
      '@recruit/candidates-ui',
      '@recruit/applications-ui',
    ],
    env: publicEnvFromWorkspace(workspaceRoot),
    async headers() {
      return [{ source: '/:path*', headers: SECURITY_HEADERS }];
    },
  };
}
