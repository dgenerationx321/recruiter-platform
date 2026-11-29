import { loadWorkspaceEnv } from '@recruit/server-core';

// e2e tests run against the docker-compose services (locally) or CI's copy of them.
loadWorkspaceEnv();
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? 'silent';
process.env.LOG_PRETTY = 'false';
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
