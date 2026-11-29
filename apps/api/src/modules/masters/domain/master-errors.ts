import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode, MASTER_TYPE_INFO, type MasterType } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

export const MasterErrors = {
  notFound: (type: MasterType) =>
    new AppError(
      CommonErrorCode.NOT_FOUND,
      `This ${MASTER_TYPE_INFO[type].singular} was not found`,
      {
        status: HttpStatus.NOT_FOUND,
      },
    ),

  duplicate: (type: MasterType, name: string) =>
    new AppError(
      'MASTER_DUPLICATE',
      `A ${MASTER_TYPE_INFO[type].singular} named "${name}" already exists`,
      {
        status: HttpStatus.CONFLICT,
        details: { issues: [{ path: 'name', message: 'This name is already in the list' }] },
      },
    ),

  versionConflict: () =>
    new AppError(
      CommonErrorCode.CONFLICT,
      'This record was changed by someone else. Reload and try again.',
      { status: HttpStatus.CONFLICT },
    ),

  /** Same envelope as schema validation, so forms can show it next to the field. */
  invalidField: (path: string, message: string) =>
    new AppError(CommonErrorCode.VALIDATION_FAILED, message, {
      status: HttpStatus.BAD_REQUEST,
      details: { issues: [{ path, message }] },
    }),
};
