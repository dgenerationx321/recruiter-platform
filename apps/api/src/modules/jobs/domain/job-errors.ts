import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode, type JobAction, type JobStatus } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

export const JobErrors = {
  notFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'Job not found', { status: HttpStatus.NOT_FOUND }),

  versionConflict: () =>
    new AppError(
      CommonErrorCode.CONFLICT,
      'This job was changed by someone else. Reload and try again.',
      { status: HttpStatus.CONFLICT },
    ),

  forbidden: (message = 'You cannot do this with this job') =>
    new AppError(CommonErrorCode.FORBIDDEN, message, { status: HttpStatus.FORBIDDEN }),

  invalidTransition: (from: JobStatus, action: JobAction) =>
    new AppError('JOB_INVALID_TRANSITION', `A job that is ${from} cannot be ${PAST[action]}`, {
      status: HttpStatus.CONFLICT,
      details: { from, action },
    }),

  notEditable: (status: JobStatus) =>
    new AppError('JOB_NOT_EDITABLE', 'This job can no longer be edited', {
      status: HttpStatus.CONFLICT,
      details: { status },
    }),

  /** A reference in the request (skill, location, client, reason, person) cannot be used. */
  invalidField: (field: string, message: string) =>
    new AppError('JOB_INVALID_FIELD', message, {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      details: { field, issues: [{ path: field, message }] },
    }),
};

const PAST: Record<JobAction, string> = {
  submit: 'submitted for approval',
  approve: 'approved',
  request_changes: 'sent back for changes',
  pause: 'put on hold',
  resume: 'resumed',
  close: 'closed',
};
