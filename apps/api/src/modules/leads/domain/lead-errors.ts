import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

export const LeadErrors = {
  notFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'Lead not found', { status: HttpStatus.NOT_FOUND }),
  forbidden: () =>
    new AppError(CommonErrorCode.FORBIDDEN, 'This lead belongs to someone else', {
      status: HttpStatus.FORBIDDEN,
    }),
  changed: () =>
    new AppError(CommonErrorCode.CONFLICT, 'This lead changed. Reload.', {
      status: HttpStatus.CONFLICT,
    }),
  notNow: (message: string) => new AppError('LEAD_STATE', message, { status: HttpStatus.CONFLICT }),
  badOwner: () =>
    new AppError(CommonErrorCode.VALIDATION_FAILED, 'Choose someone who works on leads', {
      status: HttpStatus.BAD_REQUEST,
      details: { issues: [{ path: 'ownerId', message: 'Choose someone who works on leads' }] },
    }),
  tooMany: (retryAfterSeconds: number) =>
    new AppError(CommonErrorCode.RATE_LIMITED, 'Too many requests. Try again later.', {
      status: HttpStatus.TOO_MANY_REQUESTS,
      details: { retryAfterSeconds },
    }),
};
