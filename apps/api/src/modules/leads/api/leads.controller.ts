import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type ConvertLeadRequest,
  ConvertLeadRequestSchema,
  type CreateLeadRequest,
  CreateLeadRequestSchema,
  type LeadBoard,
  type LeadDetail,
  type LeadListQuery,
  LeadListQuerySchema,
  type LeadNoteRequest,
  LeadNoteRequestSchema,
  type PersonRef,
  type PublicLeadRequest,
  PublicLeadRequestSchema,
  UlidSchema,
  type UpdateLeadRequest,
  UpdateLeadRequestSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { LeadsUseCase } from '../application/leads.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-BD-02: the BD lead pipeline. */
@Controller('internal/leads')
export class LeadsController {
  constructor(private readonly leads: LeadsUseCase) {}

  @Get()
  @RequirePermission('leads.lead.read')
  board(@Query(new ZodPipe(LeadListQuerySchema)) query: LeadListQuery): Promise<LeadBoard> {
    return this.leads.board(query);
  }

  @Get('owners')
  @RequirePermission('leads.lead.read')
  owners(): Promise<PersonRef[]> {
    return this.leads.owners();
  }

  @Get(':id')
  @RequirePermission('leads.lead.read')
  get(@Param('id', id) leadId: string): Promise<LeadDetail> {
    return this.leads.get(leadId);
  }

  @Post()
  @RequirePermission('leads.lead.manage')
  create(@Body(new ZodPipe(CreateLeadRequestSchema)) body: CreateLeadRequest): Promise<LeadDetail> {
    return this.leads.create(body);
  }

  @Patch(':id')
  @RequirePermission('leads.lead.manage')
  update(
    @Param('id', id) leadId: string,
    @Body(new ZodPipe(UpdateLeadRequestSchema)) body: UpdateLeadRequest,
  ): Promise<LeadDetail> {
    return this.leads.update(leadId, body);
  }

  @Post(':id/notes')
  @RequirePermission('leads.lead.manage')
  note(
    @Param('id', id) leadId: string,
    @Body(new ZodPipe(LeadNoteRequestSchema)) body: LeadNoteRequest,
  ): Promise<LeadDetail> {
    return this.leads.addNote(leadId, body);
  }

  /** Creating the client also needs organizations.org.manage (checked in the use case). */
  @Post(':id/convert')
  @RequirePermission('leads.lead.manage')
  convert(
    @Param('id', id) leadId: string,
    @Body(new ZodPipe(ConvertLeadRequestSchema)) body: ConvertLeadRequest,
  ): Promise<LeadDetail> {
    return this.leads.convert(leadId, body);
  }
}

/** FR-BD-01: the "Hire with us" form on the public site. */
@Controller('public/leads')
export class PublicLeadsController {
  constructor(private readonly leads: LeadsUseCase) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async capture(
    @Body(new ZodPipe(PublicLeadRequestSchema)) body: PublicLeadRequest,
  ): Promise<{ ok: true }> {
    await this.leads.capture(body);
    return { ok: true };
  }
}
