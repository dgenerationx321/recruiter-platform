import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';

export interface AppErrorOptions {
  /** HTTP status to return. Defaults by code for the common codes, else 400. */
  status?: HttpStatus;
  /** Safe-to-show structured data, e.g. { field: 'email' }. Never put secrets or PII here. */
  details?: Record<string, unknown>;
  cause?: unknown;
}

const DEFAULT_STATUS: Partial<Record<string, HttpStatus>> = {
  [CommonErrorCode.VALIDATION_FAILED]: HttpStatus.BAD_REQUEST,
  [CommonErrorCode.BAD_REQUEST]: HttpStatus.BAD_REQUEST,
  [CommonErrorCode.UNAUTHENTICATED]: HttpStatus.UNAUTHORIZED,
  [CommonErrorCode.FORBIDDEN]: HttpStatus.FORBIDDEN,
  [CommonErrorCode.NOT_FOUND]: HttpStatus.NOT_FOUND,
  [CommonErrorCode.CONFLICT]: HttpStatus.CONFLICT,
  [CommonErrorCode.PAYLOAD_TOO_LARGE]: HttpStatus.PAYLOAD_TOO_LARGE,
  [CommonErrorCode.RATE_LIMITED]: HttpStatus.TOO_MANY_REQUESTS,
  [CommonErrorCode.SERVICE_UNAVAILABLE]: HttpStatus.SERVICE_UNAVAILABLE,
  [CommonErrorCode.INTERNAL_ERROR]: HttpStatus.INTERNAL_SERVER_ERROR,
};

const UPPER_SNAKE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

/**
 * The one error type business code throws:
 * `throw new AppError('APPLICATION_DUPLICATE', 'Already applied', { status: HttpStatus.CONFLICT })`.
 * The global exception filter turns it into the standard error envelope.
 */
export class AppError extends Error {
  /** HTTP status code (a plain number so it compares cleanly with response codes). */
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    readonly code: string,
    message: string,
    options: AppErrorOptions = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    if (!UPPER_SNAKE.test(code)) {
      throw new TypeError(`AppError code must be UPPER_SNAKE, got "${code}"`);
    }
    this.name = 'AppError';
    this.status = options.status ?? DEFAULT_STATUS[code] ?? HttpStatus.BAD_REQUEST;
    this.details = options.details;
  }
}
