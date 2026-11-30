import { HttpStatus } from '@nestjs/common';
import { CANDIDATE_LIMITS, CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

const MB = 1024 * 1024;
const RESUME_TYPES = 'Upload a PDF, DOC or DOCX file';

export const FileErrors = {
  missing: () =>
    new AppError('FILE_REQUIRED', 'Choose a file to upload', {
      status: HttpStatus.BAD_REQUEST,
      details: { field: 'file', issues: [{ path: 'file', message: 'Choose a file to upload' }] },
    }),

  unsupportedType: (message: string = RESUME_TYPES) =>
    new AppError('FILE_TYPE_NOT_ALLOWED', message, {
      status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      details: { field: 'file', issues: [{ path: 'file', message }] },
    }),

  tooLarge: (maxBytes: number = CANDIDATE_LIMITS.resumeBytes) =>
    new AppError(CommonErrorCode.PAYLOAD_TOO_LARGE, `The file is larger than ${maxBytes / MB} MB`, {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      details: { field: 'file', maxBytes },
    }),

  notFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'File not found', { status: HttpStatus.NOT_FOUND }),

  /** Still waiting for the virus scan, or it failed it. */
  notReady: (scanStatus: string) =>
    new AppError(
      'FILE_NOT_AVAILABLE',
      scanStatus === 'infected'
        ? 'This file failed the virus check and cannot be downloaded'
        : 'This file is still being checked. Try again in a minute.',
      { status: HttpStatus.CONFLICT, details: { scanStatus } },
    ),
};
