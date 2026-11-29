import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import { baseConfig } from './base.mjs';

/**
 * For the Next.js apps and the shared React UI package.
 * @param {{ tsconfigRootDir: string, ignores?: string[] }} options
 * @returns {import('eslint').Linter.Config[]}
 */
export function nextConfig(options) {
  return [...nextCoreWebVitals, ...baseConfig(options)];
}
