import { DynamicModule, Module } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { LoggerModule } from 'nestjs-pino';
import type { Options as PinoHttpOptions } from 'pino-http';
import pino from 'pino';
import { resolveRequestId } from '../context/request-id';

export interface LoggingOptions {
  /** Shows up as `service` on every line, e.g. "api" or "worker". */
  service: string;
  level: pino.LevelWithSilent;
  /** Human-readable output for local development; JSON otherwise. */
  pretty: boolean;
  /** Paths that should not produce request/response log lines (they still get request context). */
  quietPaths?: string[];
  /** Where to write; stdout by default. Tests pass a stream to inspect the output. */
  destination?: pino.DestinationStream;
}

const SECRET_FIELDS = [
  'password',
  'passwordHash',
  'otp',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'totpSecret',
];

/**
 * Headers and fields that must never reach the log store. Secrets are masked wherever they
 * appear up to two levels deep in a logged object.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  ...SECRET_FIELDS.flatMap((field) => [field, `*.${field}`, `*.*.${field}`]),
];

export function levelForResponse(statusCode: number, error?: Error): pino.LevelWithSilent {
  if (error || statusCode >= 500) return 'error';
  if (statusCode >= 400) return 'warn';
  return 'info';
}

@Module({})
export class LoggingModule {
  static forRoot(options: LoggingOptions): DynamicModule {
    const quietPaths = options.quietPaths ?? ['/health'];

    const httpOptions: PinoHttpOptions = {
      level: options.level,
      base: { service: options.service },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
      genReqId: (req: IncomingMessage, res: ServerResponse) => resolveRequestId(req, res),
      // Top-level on every line logged during the request, including application logs.
      customProps: (req: IncomingMessage) => ({ requestId: resolveRequestId(req) }),
      customLogLevel: (_req, res, error) => levelForResponse(res.statusCode, error),
      autoLogging: {
        // Inside mounted middleware Express strips the mount path from req.url; originalUrl keeps it.
        ignore: (req) => {
          const url =
            (req as IncomingMessage & { originalUrl?: string }).originalUrl ?? req.url ?? '';
          return quietPaths.some((path) => url.startsWith(path));
        },
      },
      serializers: {
        req: (req: { method?: string; url?: string; remoteAddress?: string }) => ({
          method: req.method,
          url: req.url,
          remoteAddress: req.remoteAddress,
        }),
        res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      },
      ...(options.pretty && !options.destination
        ? {
            transport: {
              target: require.resolve('pino-pretty'),
              options: {
                singleLine: true,
                translateTime: 'SYS:HH:MM:ss.l',
                ignore: 'pid,hostname',
              },
            },
          }
        : {}),
    };

    return {
      module: LoggingModule,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: options.destination ? [httpOptions, options.destination] : httpOptions,
          forRoutes: ['*path'],
        }),
      ],
    };
  }
}
