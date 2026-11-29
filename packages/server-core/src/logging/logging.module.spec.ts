import { Body, Controller, Get, INestApplication, Logger, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Writable } from 'node:stream';
import request from 'supertest';
import { AppLogger } from '.';
import { RequestContextModule } from '../context';
import { LoggingModule } from './logging.module';

type LogLine = Record<string, unknown>;

@Controller('demo')
class DemoController {
  private readonly logger = new Logger('Demo');

  @Get()
  handle() {
    this.logger.log('handling demo');
    return { ok: true };
  }

  @Post('login')
  login(@Body() body: { email: string; password: string }) {
    this.logger.log({ credentials: body }, 'login attempt');
    return { ok: true };
  }

  @Get('fail')
  fail() {
    throw new Error('boom');
  }
}

describe('LoggingModule (JSON output)', () => {
  let app: INestApplication;
  const lines: LogLine[] = [];

  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      for (const raw of chunk.toString('utf8').split('\n').filter(Boolean)) {
        lines.push(JSON.parse(raw) as LogLine);
      }
      done();
    },
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        LoggingModule.forRoot({
          service: 'test-svc',
          level: 'info',
          pretty: false,
          destination: sink,
        }),
        RequestContextModule,
      ],
      controllers: [DemoController],
    }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    app.useLogger(app.get(AppLogger));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    lines.length = 0;
  });

  const linesFor = (requestId: string) => lines.filter((line) => line.requestId === requestId);

  it('writes JSON with service, ISO time, level label and a top-level requestId', async () => {
    await request(app.getHttpServer()).get('/demo').set('x-request-id', 'log-1').expect(200);

    const [appLine, completed] = [
      linesFor('log-1').find((l) => l.msg === 'handling demo'),
      linesFor('log-1').find((l) => l.msg === 'request completed'),
    ];
    expect(appLine).toMatchObject({ service: 'test-svc', level: 'info', context: 'Demo' });
    expect(completed).toMatchObject({
      service: 'test-svc',
      level: 'info',
      req: { method: 'GET', url: '/demo' },
      res: { statusCode: 200 },
    });
    expect(new Date(completed?.time as string).toISOString()).toBe(completed?.time);
  });

  it('logs 5xx responses at error level', async () => {
    await request(app.getHttpServer()).get('/demo/fail').set('x-request-id', 'log-2').expect(500);
    const completed = linesFor('log-2').find(
      (l) => (l.res as { statusCode?: number })?.statusCode === 500,
    );
    expect(completed?.level).toBe('error');
  });

  it('redacts secrets and never logs headers such as cookies', async () => {
    await request(app.getHttpServer())
      .post('/demo/login')
      .set('x-request-id', 'log-3')
      .set('Cookie', 'session=abc')
      .send({ email: 'a@b.test', password: 'hunter2' })
      .expect(201);

    const output = JSON.stringify(linesFor('log-3'));
    expect(output).toContain('[REDACTED]');
    expect(output).not.toContain('hunter2');
    expect(output).not.toContain('session=abc');
  });

  it('does not log request lines for health checks', async () => {
    await request(app.getHttpServer()).get('/health/live').set('x-request-id', 'log-4');
    expect(linesFor('log-4').filter((l) => l.msg?.toString().startsWith('request'))).toEqual([]);
  });
});
