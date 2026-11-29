import {
  BadGatewayException,
  ConflictException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { mapException } from './all-exceptions.filter';
import { AppError } from './app-error';

describe('AppError', () => {
  it('defaults status from common codes and to 400 otherwise', () => {
    expect(new AppError('NOT_FOUND', 'x').status).toBe(404);
    expect(new AppError('APPLICATION_DUPLICATE', 'x').status).toBe(400);
    expect(new AppError('APPLICATION_DUPLICATE', 'x', { status: HttpStatus.CONFLICT }).status).toBe(
      409,
    );
  });

  it('rejects codes that are not UPPER_SNAKE', () => {
    expect(() => new AppError('notFound', 'x')).toThrow(TypeError);
  });
});

describe('mapException', () => {
  it('maps AppError with its code, message and details', () => {
    const error = new AppError('APPLICATION_DUPLICATE', 'Already applied', {
      status: HttpStatus.CONFLICT,
      details: { jobId: 'j1' },
    });
    expect(mapException(error)).toEqual({
      status: 409,
      code: 'APPLICATION_DUPLICATE',
      message: 'Already applied',
      details: { jobId: 'j1' },
    });
  });

  it('hides the message and details of a 5xx AppError', () => {
    const error = new AppError('AI_PROVIDER_DOWN', 'key sk-123 rejected', {
      status: HttpStatus.BAD_GATEWAY,
      details: { key: 'sk-123' },
    });
    expect(mapException(error)).toEqual({
      status: 502,
      code: 'AI_PROVIDER_DOWN',
      message: 'Internal server error',
    });
  });

  it('maps ZodError to VALIDATION_FAILED with issue paths', () => {
    const result = z.object({ email: z.email() }).safeParse({ email: 'nope' });
    expect(result.success).toBe(false);
    const mapped = mapException(result.error);
    expect(mapped.status).toBe(400);
    expect(mapped.code).toBe('VALIDATION_FAILED');
    expect(mapped.details).toEqual({ issues: [{ path: 'email', message: expect.any(String) }] });
  });

  it('maps Nest HttpExceptions to common codes', () => {
    expect(mapException(new NotFoundException('Job not found'))).toEqual({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Job not found',
    });
    expect(mapException(new ConflictException()).code).toBe('CONFLICT');
    expect(mapException(new BadGatewayException('upstream said secret')).message).toBe(
      'Internal server error',
    );
  });

  it('maps unknown errors to a generic 500', () => {
    expect(mapException(new Error('db password is hunter2'))).toEqual({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
  });
});
