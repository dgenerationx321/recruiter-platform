module.exports = require('@recruit/config/jest').createJestConfig({
  kind: 'e2e',
  setupFiles: ['<rootDir>/test/setup-env.ts'],
  overrides: { globalSetup: '<rootDir>/test/global-setup.ts' },
});
