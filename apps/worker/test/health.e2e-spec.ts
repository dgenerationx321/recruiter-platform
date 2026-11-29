import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthResponseSchema } from '@recruit/contracts';
import request from 'supertest';
import { parseWorkerEnv } from '../src/config/env';
import { WorkerModule } from '../src/worker.module';

describe('Worker health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(parseWorkerEnv())],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health/live → 200', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200);
  });

  it('GET /health/ready → 200 with mysql and redis up', async () => {
    const res = await request(app.getHttpServer()).get('/health/ready').expect(200);
    const body = HealthResponseSchema.parse(res.body);
    expect(Object.keys(body.details).sort()).toEqual(['mysql', 'redis']);
    expect(body.details.mysql?.status).toBe('up');
    expect(body.details.redis?.status).toBe('up');
  });
});
