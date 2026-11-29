import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

export const CandidateErrors = {
  notFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'Candidate not found', {
      status: HttpStatus.NOT_FOUND,
    }),

  documentNotFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'Document not found', {
      status: HttpStatus.NOT_FOUND,
    }),

  versionConflict: () =>
    new AppError(
      CommonErrorCode.CONFLICT,
      'This profile was changed somewhere else. Reload and try again.',
      { status: HttpStatus.CONFLICT },
    ),

  /** Dedupe rule 1: email and phone each belong to one candidate. */
  duplicate: (field: 'email' | 'phone', existingId: string) =>
    new AppError(
      'CANDIDATE_DUPLICATE',
      field === 'email'
        ? 'A candidate with this email already exists'
        : 'A candidate with this mobile number already exists',
      {
        status: HttpStatus.CONFLICT,
        details: {
          field,
          candidateId: existingId,
          issues: [{ path: field, message: 'Already on another candidate' }],
        },
      },
    ),

  needsContact: () =>
    new AppError('CANDIDATE_CONTACT_REQUIRED', 'Keep an email address or a mobile number', {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      details: {
        field: 'email',
        issues: [{ path: 'email', message: 'Keep an email address or a mobile number' }],
      },
    }),

  /** A reference in the request (skill, location, qualification) cannot be used. */
  invalidField: (field: string, message: string) =>
    new AppError('CANDIDATE_INVALID_FIELD', message, {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      details: { field, issues: [{ path: field, message }] },
    }),

  notParsed: () =>
    new AppError('RESUME_NOT_PARSED', 'This resume has not been read yet', {
      status: HttpStatus.CONFLICT,
    }),
};
