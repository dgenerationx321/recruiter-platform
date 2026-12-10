import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppLogger, EnvValidationError, loadWorkspaceEnv } from '@recruit/server-core';
import { AppModule } from './app.module';
import { parseApiEnv } from './config/env';
import { configureApp } from './http/configure-app';

async function bootstrap(): Promise<void> {
  loadWorkspaceEnv();
  const env = parseApiEnv();

  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(env), {
    bufferLogs: true,
    // Webhooks (Razorpay) are verified against the exact bytes received.
    rawBody: true,
  });
  const logger = app.get(AppLogger);
  app.useLogger(logger);
  configureApp(app, env);

  await app.listen(env.API_PORT);
  logger.log(`API listening on port ${env.API_PORT}`, 'Bootstrap');
}

bootstrap().catch((error: unknown) => {
  // Logger may not exist yet (e.g. invalid env), so fall back to stderr.
  console.error(error instanceof EnvValidationError ? error.message : error);
  process.exit(1);
});
