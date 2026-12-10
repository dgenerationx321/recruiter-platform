import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  type EraseAccountRequest,
  EraseAccountRequestSchema,
  type MyDataExport,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { PrivacyUseCase } from '../application/privacy.usecase';

/** FR-ADM-13: the candidate's data rights under the DPDP Act. */
@Controller('candidate')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyUseCase) {}

  @Get('my-data')
  @RequirePermission('candidates.self.manage')
  export(): Promise<MyDataExport> {
    return this.privacy.export();
  }

  @Post('erase')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('candidates.self.manage')
  // The body only proves intent; the confirmation word is checked by the schema.
  erase(@Body(new ZodPipe(EraseAccountRequestSchema)) _body: EraseAccountRequest): Promise<void> {
    return this.privacy.erase();
  }
}
