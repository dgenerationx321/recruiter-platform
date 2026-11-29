import { loadWorkspaceEnv } from '@recruit/server-core';

// e2e tests run against the docker-compose services (locally) or CI's copy of them, using the
// *_test MySQL database and a separate Redis database.
loadWorkspaceEnv();
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? 'silent';
process.env.LOG_PRETTY = 'false';
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
if (process.env.TEST_REDIS_URL) process.env.REDIS_URL = process.env.TEST_REDIS_URL;
process.env.ELASTICSEARCH_INDEX_PREFIX = 'test_';
// Parsing runs on the offline rules parser and without a virus scanner, whatever .env says.
process.env.AI_PROVIDER = 'rules';
process.env.FILE_SCAN_MODE = 'off';
