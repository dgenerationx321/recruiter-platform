import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppLogger, EnvValidationError, loadWorkspaceEnv } from '@recruit/server-core';
import { parseWorkerEnv } from './config/env';
import { WorkerModule } from './worker.module';

/**
 * The worker runs BullMQ processors and cron jobs. It also listens on WORKER_PORT, but only
 * for health checks; it serves no business routes.
 */
async function bootstrap(): Promise<void> {
  loadWorkspaceEnv();
  const env = parseWorkerEnv();

  const app = await NestFactory.create<NestExpressApplication>(WorkerModule.register(env), {
    bufferLogs: true,
  });
  const logger = app.get(AppLogger);
  app.useLogger(logger);
  app.disable('x-powered-by');
  // Lets in-flight jobs finish (BullMQ workers close gracefully) on SIGTERM.
  app.enableShutdownHooks();

  await app.listen(env.WORKER_PORT);
  logger.log(`Worker running; health on port ${env.WORKER_PORT}`, 'Bootstrap');
}

bootstrap().catch((error: unknown) => {
  console.error(error instanceof EnvValidationError ? error.message : error);
  process.exit(1);
});
