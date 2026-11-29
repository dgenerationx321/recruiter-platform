// Shared Jest setup for Node packages (API, worker, libraries).
// ts-jest transpiles only (type checking is the `typecheck` task's job), which keeps tests fast.

/**
 * @param {{ kind?: 'unit' | 'e2e', setupFiles?: string[], overrides?: import('jest').Config }} [options]
 * @returns {import('jest').Config}
 */
function createJestConfig(options = {}) {
  const kind = options.kind ?? 'unit';
  return {
    rootDir: process.cwd(),
    testEnvironment: 'node',
    moduleFileExtensions: ['ts', 'js', 'json'],
    testRegex: kind === 'e2e' ? 'test/.*\\.e2e-spec\\.ts$' : 'src/.*\\.spec\\.ts$',
    transform: {
      '^.+\\.ts$': ['ts-jest', { tsconfig: { isolatedModules: true } }],
    },
    setupFiles: options.setupFiles ?? [],
    collectCoverageFrom: [
      'src/**/*.ts',
      '!src/**/*.spec.ts',
      '!src/**/index.ts',
      '!src/main.ts',
      '!src/generated/**',
    ],
    coverageDirectory: 'coverage',
    ...(kind === 'e2e' ? { testTimeout: 30_000, maxWorkers: 1 } : {}),
    ...options.overrides,
  };
}

module.exports = { createJestConfig };
