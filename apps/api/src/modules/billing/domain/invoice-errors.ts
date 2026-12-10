import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

export const InvoiceErrors = {
  notFound: () =>
    new AppError(CommonErrorCode.NOT_FOUND, 'Invoice not found', { status: HttpStatus.NOT_FOUND }),
  changed: () =>
    new AppError(CommonErrorCode.CONFLICT, 'This invoice changed. Reload.', {
      status: HttpStatus.CONFLICT,
    }),
  notNow: (message: string) =>
    new AppError('INVOICE_STATE', message, { status: HttpStatus.CONFLICT }),
  profileMissing: () =>
    new AppError('BILLING_PROFILE_MISSING', 'Set our billing details before issuing invoices', {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
    }),
  addressMissing: () =>
    new AppError(
      'CLIENT_BILLING_ADDRESS_MISSING',
      "Add the client's billing address: its state is the place of supply",
      { status: HttpStatus.UNPROCESSABLE_ENTITY },
    ),
  tooMuch: (message: string) =>
    new AppError(CommonErrorCode.VALIDATION_FAILED, message, {
      status: HttpStatus.BAD_REQUEST,
      details: { issues: [{ path: 'amountRupees', message }] },
    }),
};
