import { baseConfig } from './base.mjs';
import { recruitPlugin } from './rules/no-cross-module-internals.mjs';

/**
 * For NestJS apps and server libraries. Adds the module-boundary rule
 * (NFR Maintainability: "module boundaries enforced by lint rules").
 * @param {{ tsconfigRootDir: string, ignores?: string[] }} options
 * @returns {import('eslint').Linter.Config[]}
 */
export function nestConfig(options) {
  return [
    ...baseConfig(options),
    {
      plugins: { recruit: recruitPlugin },
      rules: {
        'recruit/no-cross-module-internals': 'error',
        // Nest modules are classes with only decorators.
        '@typescript-eslint/no-extraneous-class': 'off',
      },
    },
  ];
}
