import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

export const RubricErrors = {
  notFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'This job has no rubric yet', {
      status: HttpStatus.NOT_FOUND,
    }),
  locked: () =>
    new AppError('RUBRIC_LOCKED', 'The rubric is locked. Unlock it to make changes.', {
      status: HttpStatus.CONFLICT,
    }),
  notLocked: () =>
    new AppError('RUBRIC_NOT_LOCKED', 'The rubric is not locked', { status: HttpStatus.CONFLICT }),
  versionConflict: () =>
    new AppError(
      CommonErrorCode.CONFLICT,
      'The rubric was changed by someone else. Reload and try again.',
      { status: HttpStatus.CONFLICT },
    ),
};
