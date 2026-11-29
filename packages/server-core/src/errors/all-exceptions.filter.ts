import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { CommonErrorCode, type ErrorResponse } from '@recruit/contracts';
import type { IncomingMessage } from 'node:http';
import { ZodError } from 'zod';
import { resolveRequestId } from '../context/request-id';
import { AppError } from './app-error';

const CODE_BY_STATUS: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: CommonErrorCode.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: CommonErrorCode.UNAUTHENTICATED,
  [HttpStatus.FORBIDDEN]: CommonErrorCode.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: CommonErrorCode.NOT_FOUND,
  [HttpStatus.CONFLICT]: CommonErrorCode.CONFLICT,
  [HttpStatus.PAYLOAD_TOO_LARGE]: CommonErrorCode.PAYLOAD_TOO_LARGE,
  [HttpStatus.TOO_MANY_REQUESTS]: CommonErrorCode.RATE_LIMITED,
  [HttpStatus.SERVICE_UNAVAILABLE]: CommonErrorCode.SERVICE_UNAVAILABLE,
};

const INTERNAL_MESSAGE = 'Internal server error';

export interface MappedError {
  status: number;
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/** Message text of a Nest HttpException, whether its response is a string or { message }. */
function httpExceptionMessage(exception: HttpException): string {
  const response = exception.getResponse();
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  if (Array.isArray(message)) return message.join('; ');
  return typeof message === 'string' ? message : exception.message;
}

/** Maps anything thrown to status + code + client-safe message. 5xx never leak internals. */
export function mapException(exception: unknown): MappedError {
  if (exception instanceof AppError) {
    const internal = exception.status >= 500;
    return {
      status: exception.status,
      code: exception.code,
      message: internal ? INTERNAL_MESSAGE : exception.message,
      ...(exception.details && !internal ? { details: exception.details } : {}),
    };
  }

  if (exception instanceof ZodError) {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: CommonErrorCode.VALIDATION_FAILED,
      message: 'Request validation failed',
      details: {
        issues: exception.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status >= 500) {
      return {
        status,
        code: CODE_BY_STATUS[status] ?? CommonErrorCode.INTERNAL_ERROR,
        message: INTERNAL_MESSAGE,
      };
    }
    return {
      status,
      code: CODE_BY_STATUS[status] ?? CommonErrorCode.BAD_REQUEST,
      message: httpExceptionMessage(exception),
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: CommonErrorCode.INTERNAL_ERROR,
    message: INTERNAL_MESSAGE,
  };
}

/** Turns every thrown error into the one error envelope from docs/lld-api.md §12.1. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<IncomingMessage>();
    const res = ctx.getResponse<unknown>();
    const requestId = resolveRequestId(req);
    const mapped = mapException(exception);

    if (mapped.status >= 500) {
      this.logger.error({ err: exception, requestId }, 'Unhandled error');
    }

    const body: ErrorResponse = {
      error: {
        code: mapped.code,
        message: mapped.message,
        ...(mapped.details ? { details: mapped.details } : {}),
        requestId,
      },
    };
    this.adapterHost.httpAdapter.reply(res, body, mapped.status);
  }
}
