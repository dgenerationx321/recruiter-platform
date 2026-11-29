import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

export const OrgErrors = {
  notFound: (what = 'Organization') =>
    new AppError(CommonErrorCode.NOT_FOUND, `${what} not found`, { status: HttpStatus.NOT_FOUND }),

  versionConflict: () =>
    new AppError(
      CommonErrorCode.CONFLICT,
      'This record was changed by someone else. Reload and try again.',
      { status: HttpStatus.CONFLICT },
    ),

  gstinTaken: (orgId: string) =>
    new AppError('GSTIN_ALREADY_REGISTERED', 'Another client already uses this GSTIN', {
      status: HttpStatus.CONFLICT,
      details: { orgId },
    }),

  teamNameTaken: () =>
    new AppError('TEAM_NAME_TAKEN', 'A team with this name already exists', {
      status: HttpStatus.CONFLICT,
    }),

  /** e.g. an account manager who is not active or does not hold the account_manager role. */
  notAssignable: (field: string, message: string) =>
    new AppError('NOT_ASSIGNABLE', message, {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      details: { field },
    }),

  archived: () =>
    new AppError('ORG_ARCHIVED', 'This client is archived. Restore it before inviting users.', {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
    }),
};
