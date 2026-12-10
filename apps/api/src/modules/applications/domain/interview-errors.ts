import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

export const InterviewErrors = {
  notFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'Interview not found', {
      status: HttpStatus.NOT_FOUND,
    }),

  /** The round is in a state where this change makes no sense (e.g. cancelling a done round). */
  notNow: (message: string) =>
    new AppError('INTERVIEW_INVALID_CHANGE', message, { status: HttpStatus.CONFLICT }),

  forbidden: (message = 'You cannot change this interview') =>
    new AppError(CommonErrorCode.FORBIDDEN, message, { status: HttpStatus.FORBIDDEN }),

  invalid: (path: string, message: string) =>
    new AppError(CommonErrorCode.VALIDATION_FAILED, message, {
      status: HttpStatus.BAD_REQUEST,
      details: { issues: [{ path, message }] },
    }),

  versionConflict: () =>
    new AppError(
      CommonErrorCode.CONFLICT,
      'This interview was changed by someone else. Reload and try again.',
      { status: HttpStatus.CONFLICT },
    ),
};
