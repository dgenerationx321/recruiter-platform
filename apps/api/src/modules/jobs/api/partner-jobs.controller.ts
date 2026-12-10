import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  type PartnerJob,
  type PartnerListQuery,
  PartnerListQuerySchema,
  type PartnerPage,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { ApiKeyGuard, ApiScope } from '../../integrations';
import { PartnerJobsUseCase } from '../application/partner-jobs.usecase';

/** FR-PLT-09: published jobs for partners (`Authorization: Bearer rk_…`, scope jobs:read). */
@Controller('partner/v1/jobs')
@Public()
@UseGuards(ApiKeyGuard)
export class PartnerJobsController {
  constructor(private readonly jobs: PartnerJobsUseCase) {}

  /** Jobs changed since `updatedSince` (or the cursor), oldest change first. */
  @Get()
  @ApiScope('jobs:read')
  list(
    @Query(new ZodPipe(PartnerListQuerySchema)) query: PartnerListQuery,
  ): Promise<PartnerPage<PartnerJob>> {
    return this.jobs.list(query);
  }
}
