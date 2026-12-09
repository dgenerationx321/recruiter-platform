import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import type { MachineErrorCode } from './stage-machine';

const MACHINE_STATUS: Record<MachineErrorCode, HttpStatus> = {
  APPLICATION_FORBIDDEN: HttpStatus.FORBIDDEN,
  APPLICATION_INVALID_MOVE: HttpStatus.CONFLICT,
  APPLICATION_STAGE_LOCKED: HttpStatus.CONFLICT,
  APPLICATION_SKIP_NOT_ALLOWED: HttpStatus.FORBIDDEN,
  APPLICATION_JOB_CLOSED: HttpStatus.CONFLICT,
};

export const ApplicationErrors = {
  notFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'Application not found', {
      status: HttpStatus.NOT_FOUND,
    }),

  duplicate: (applicationId: string) =>
    new AppError('APPLICATION_DUPLICATE', 'You have already applied to this job', {
      status: HttpStatus.CONFLICT,
      details: { applicationId },
    }),

  /** FR-CAN-06: applying needs a profile recruiters can act on. */
  profileIncomplete: (missing: string[]) =>
    new AppError('APPLICATION_PROFILE_INCOMPLETE', `Add ${missing.join(' and ')} to apply`, {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      details: { missing },
    }),

  answers: (problems: { questionId: string; message: string }[]) =>
    new AppError(CommonErrorCode.VALIDATION_FAILED, 'Some answers need attention', {
      status: HttpStatus.BAD_REQUEST,
      details: {
        issues: problems.map((p) => ({ path: `answers.${p.questionId}`, message: p.message })),
      },
    }),

  reason: () =>
    new AppError(CommonErrorCode.VALIDATION_FAILED, 'Choose one of the listed reasons', {
      status: HttpStatus.BAD_REQUEST,
      details: { issues: [{ path: 'reasonId', message: 'Choose one of the listed reasons' }] },
    }),

  versionConflict: () =>
    new AppError(
      CommonErrorCode.CONFLICT,
      'This application was changed by someone else. Reload and try again.',
      { status: HttpStatus.CONFLICT },
    ),

  machine: (code: MachineErrorCode, message: string) =>
    new AppError(code, message, { status: MACHINE_STATUS[code] }),
};
