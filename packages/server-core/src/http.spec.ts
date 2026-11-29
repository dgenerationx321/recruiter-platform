import { Controller, Get, INestApplication, Injectable, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { RequestContext, RequestContextModule } from './context';
import { AllExceptionsFilter, AppError } from './errors';
import { HealthModule, HealthProbe } from './health';
import { LoggingModule } from './logging';

let dependencyUp = true;

@Injectable()
class FakeDbProbe implements HealthProbe {
  readonly key = 'mysql';
  ping(): Promise<void> {
    return dependencyUp ? Promise.resolve() : Promise.reject(new Error('connect ECONNREFUSED'));
  }
}

@Injectable()
class HangingProbe implements HealthProbe {
  readonly key = 'slow';
  ping(): Promise<void> {
    return dependencyUp ? Promise.resolve() : new Promise(() => undefined);
  }
}

@Controller('demo')
class DemoController {
  @Get('context')
  context() {
    return { requestId: RequestContext.requestId() };
  }

  @Get('app-error')
  appError() {
    throw new AppError('APPLICATION_DUPLICATE', 'Already applied', { status: 409 });
  }

  @Get('crash')
  crash() {
    throw new Error('secret internals');
  }
}

@Module({
  imports: [
    LoggingModule.forRoot({ service: 'test', level: 'silent', pretty: false }),
    RequestContextModule,
    HealthModule.register({ probes: [FakeDbProbe, HangingProbe] }),
  ],
  controllers: [DemoController],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
class TestAppModule {}

describe('server-core HTTP wiring', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [TestAppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    dependencyUp = true;
  });

  it('exposes the request ID to handlers and echoes it in the response header', async () => {
    const res = await request(app.getHttpServer())
      .get('/demo/context')
      .set('x-request-id', 'req-42');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('req-42');
    expect(res.body).toEqual({ requestId: 'req-42' });
  });

  it('renders AppError in the standard envelope', async () => {
    const res = await request(app.getHttpServer())
      .get('/demo/app-error')
      .set('x-request-id', 'req-43');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: 'APPLICATION_DUPLICATE', message: 'Already applied', requestId: 'req-43' },
    });
  });

  it('hides internals of unexpected errors', async () => {
    const res = await request(app.getHttpServer()).get('/demo/crash');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('secret');
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('uses the envelope for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('GET /health/live is always ok', async () => {
    dependencyUp = false;
    const res = await request(app.getHttpServer()).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('GET /health/ready reports each probe when up', async () => {
    const res = await request(app.getHttpServer()).get('/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.details.mysql).toEqual({ status: 'up', latencyMs: expect.any(Number) });
  });

  it('GET /health/ready returns 503 naming the failed and timed-out probes', async () => {
    dependencyUp = false;
    const res = await request(app.getHttpServer()).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
    expect(res.body.error.mysql).toEqual({ status: 'down', message: 'connect ECONNREFUSED' });
    expect(res.body.error.slow).toEqual({ status: 'down', message: 'timed out after 3000 ms' });
  }, 10_000);
});
