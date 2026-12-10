import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type PartnerLead,
  type PartnerLeadRequest,
  PartnerLeadRequestSchema,
  type PartnerListQuery,
  PartnerListQuerySchema,
  type PartnerPage,
  UlidSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { ApiKeyGuard, ApiScope, Partner, type PartnerCaller } from '../../integrations';
import { PartnerLeadsUseCase } from '../application/partner-leads.usecase';

/** FR-BD-03, FR-PLT-09: leads for a CRM, with a partner API key (`Authorization: Bearer rk_…`). */
@Controller('partner/v1/leads')
@Public()
@UseGuards(ApiKeyGuard)
export class PartnerLeadsController {
  constructor(private readonly leads: PartnerLeadsUseCase) {}

  /** Leads changed since `updatedSince` (or the cursor), oldest change first. */
  @Get()
  @ApiScope('leads:read')
  list(
    @Query(new ZodPipe(PartnerListQuerySchema)) query: PartnerListQuery,
  ): Promise<PartnerPage<PartnerLead>> {
    return this.leads.list(query);
  }

  @Get(':id')
  @ApiScope('leads:read')
  get(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<PartnerLead> {
    return this.leads.get(id);
  }

  /** `created` is false when an open lead with this email already existed (a note was added). */
  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiScope('leads:write')
  create(
    @Body(new ZodPipe(PartnerLeadRequestSchema)) body: PartnerLeadRequest,
    @Partner() caller: PartnerCaller,
  ): Promise<{ lead: PartnerLead; created: boolean }> {
    return this.leads.create(body, caller);
  }
}
