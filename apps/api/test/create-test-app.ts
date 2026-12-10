import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { type ApiEnv, parseApiEnv } from '../src/config/env';
import { configureApp } from '../src/http/configure-app';

/** Boots the real AppModule with the same HTTP setup as main.ts. */
export async function createTestApp(
  overrides: Partial<Record<keyof ApiEnv, string>> = {},
): Promise<NestExpressApplication> {
  const env = parseApiEnv({ ...process.env, ...overrides });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register(env)],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
    rawBody: true,
  });
  configureApp(app, env);
  await app.init();
  return app;
}
