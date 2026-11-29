import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorResponseSchema, HealthResponseSchema } from '@recruit/contracts';
import request from 'supertest';
import { createTestApp } from './create-test-app';

describe('Health (e2e)', () => {
  describe('with all dependencies up', () => {
    let app: NestExpressApplication;

    beforeAll(async () => {
      app = await createTestApp({ CORS_ORIGINS: 'http://localhost:3000' });
    });

    afterAll(async () => {
      await app.close();
    });

    it('GET /health/live → 200', async () => {
      const res = await request(app.getHttpServer()).get('/health/live').expect(200);
      expect(HealthResponseSchema.parse(res.body).status).toBe('ok');
    });

    it('GET /health/ready → 200 with every dependency up', async () => {
      const res = await request(app.getHttpServer()).get('/health/ready');
      expect(res.status).toBe(200);
      const body = HealthResponseSchema.parse(res.body);
      expect(Object.keys(body.details).sort()).toEqual(
        ['elasticsearch', 'mysql', 'objectStorage', 'redis'].sort(),
      );
      for (const component of Object.values(body.details)) {
        expect(component.status).toBe('up');
      }
    });

    it('returns and echoes X-Request-Id', async () => {
      const res = await request(app.getHttpServer())
        .get('/health/live')
        .set('x-request-id', 'e2e-req-1');
      expect(res.headers['x-request-id']).toBe('e2e-req-1');
    });

    it('answers unknown routes with the error envelope', async () => {
      const res = await request(app.getHttpServer()).get('/does-not-exist').expect(404);
      const body = ErrorResponseSchema.parse(res.body);
      expect(body.error.code).toBe('NOT_FOUND');
      expect(body.error.requestId).toBe(res.headers['x-request-id']);
    });

    it('sets security headers and hides the framework', async () => {
      const res = await request(app.getHttpServer()).get('/health/live');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['strict-transport-security']).toBeDefined();
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('allows configured origins only', async () => {
      const allowed = await request(app.getHttpServer())
        .get('/health/live')
        .set('Origin', 'http://localhost:3000');
      expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
      expect(allowed.headers['access-control-allow-credentials']).toBe('true');

      const blocked = await request(app.getHttpServer())
        .get('/health/live')
        .set('Origin', 'https://evil.example');
      expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('with Redis unreachable', () => {
    let app: NestExpressApplication;

    beforeAll(async () => {
      // Port 1 is never a Redis server; the client fails fast (offline queue disabled).
      app = await createTestApp({ REDIS_URL: 'redis://127.0.0.1:1' });
    });

    afterAll(async () => {
      await app.close();
    });

    it('GET /health/ready → 503 naming redis, while live stays 200', async () => {
      const ready = await request(app.getHttpServer()).get('/health/ready');
      expect(ready.status).toBe(503);
      const body = HealthResponseSchema.parse(ready.body);
      expect(body.status).toBe('error');
      expect(body.error?.redis?.status).toBe('down');
      expect(body.details.mysql?.status).toBe('up');

      await request(app.getHttpServer()).get('/health/live').expect(200);
    });
  });
});
