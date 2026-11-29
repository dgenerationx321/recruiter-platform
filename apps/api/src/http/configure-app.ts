import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { REQUEST_ID_HEADER } from '@recruit/contracts';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { ApiEnv } from '../config/env';

/**
 * HTTP-level setup shared by main.ts and the e2e tests, so tests exercise the same app
 * that production runs.
 */
export function configureApp(app: NestExpressApplication, env: ApiEnv): void {
  // Behind Nginx / the load balancer on a private network: trust its X-Forwarded-* headers.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    allowedHeaders: ['content-type', 'x-csrf-token', REQUEST_ID_HEADER, 'authorization'],
    exposedHeaders: [REQUEST_ID_HEADER],
  });
  app.enableShutdownHooks();

  if (env.API_DOCS_ENABLED) {
    const config = new DocumentBuilder()
      .setTitle('Recruit Platform API')
      .setDescription('Internal API documentation (docs/lld-api.md)')
      .setVersion('0.0.0')
      .build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));
  }
}
