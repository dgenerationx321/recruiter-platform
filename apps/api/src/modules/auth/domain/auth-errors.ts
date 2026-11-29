import { HttpStatus } from '@nestjs/common';
import { AuthErrorCode, CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

/** Auth failures. Messages are safe to show and never reveal whether an account exists. */
export const AuthErrors = {
  invalidCredentials: () =>
    new AppError(AuthErrorCode.INVALID_CREDENTIALS, 'Email or password is incorrect', {
      status: HttpStatus.UNAUTHORIZED,
    }),

  accountLocked: (retryAfterSeconds: number) =>
    new AppError(AuthErrorCode.ACCOUNT_LOCKED, 'Too many failed attempts. Try again later.', {
      status: HttpStatus.TOO_MANY_REQUESTS,
      details: { retryAfterSeconds },
    }),

  rateLimited: (retryAfterSeconds: number) =>
    new AppError(CommonErrorCode.RATE_LIMITED, 'Too many requests. Try again later.', {
      status: HttpStatus.TOO_MANY_REQUESTS,
      details: { retryAfterSeconds },
    }),

  invalidCode: (attemptsLeft?: number) =>
    new AppError(AuthErrorCode.INVALID_CODE, 'That code is not correct', {
      status: HttpStatus.BAD_REQUEST,
      ...(attemptsLeft !== undefined ? { details: { attemptsLeft } } : {}),
    }),

  codeExpired: () =>
    new AppError(AuthErrorCode.CODE_EXPIRED, 'That code has expired. Request a new one.', {
      status: HttpStatus.BAD_REQUEST,
    }),

  tooManyAttempts: () =>
    new AppError(AuthErrorCode.TOO_MANY_ATTEMPTS, 'Too many wrong codes. Request a new one.', {
      status: HttpStatus.TOO_MANY_REQUESTS,
    }),

  methodDisabled: () =>
    new AppError(AuthErrorCode.LOGIN_METHOD_DISABLED, 'This sign-in method is not available', {
      status: HttpStatus.FORBIDDEN,
    }),

  invalidDestination: (channel: 'sms' | 'email') =>
    new AppError(
      AuthErrorCode.INVALID_DESTINATION,
      channel === 'sms' ? 'Enter a valid mobile number' : 'Enter a valid email address',
      { status: HttpStatus.BAD_REQUEST },
    ),

  invalidToken: () =>
    new AppError(AuthErrorCode.INVALID_TOKEN, 'This link or step has expired. Start again.', {
      status: HttpStatus.BAD_REQUEST,
    }),

  sessionExpired: () =>
    new AppError(AuthErrorCode.SESSION_EXPIRED, 'Your session has ended. Sign in again.', {
      status: HttpStatus.UNAUTHORIZED,
    }),

  refreshConflict: () =>
    new AppError(AuthErrorCode.REFRESH_CONFLICT, 'Session was refreshed by another tab', {
      status: HttpStatus.CONFLICT,
    }),

  unauthenticated: () =>
    new AppError(CommonErrorCode.UNAUTHENTICATED, 'Sign in to continue', {
      status: HttpStatus.UNAUTHORIZED,
    }),
};
