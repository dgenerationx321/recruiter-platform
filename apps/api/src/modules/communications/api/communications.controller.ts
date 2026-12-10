import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type ListTemplatesQuery,
  ListTemplatesQuerySchema,
  type MessageItem,
  type MessageTemplate,
  type MessageTemplateRequest,
  MessageTemplateRequestSchema,
  type SendMessagesRequest,
  SendMessagesRequestSchema,
  type SendMessagesResult,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { MessageLogUseCase } from '../application/message-log.usecase';
import { SendMessagesUseCase } from '../application/send-messages.usecase';
import { TemplatesUseCase } from '../application/templates.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-REC-14, FR-ADM-07: templates, sending to candidates, and the message log. */
@Controller('internal')
export class CommunicationsController {
  constructor(
    private readonly templates: TemplatesUseCase,
    private readonly sender: SendMessagesUseCase,
    private readonly log: MessageLogUseCase,
  ) {}

  @Get('message-templates')
  @RequirePermission('communications.message.send')
  list(
    @Query(new ZodPipe(ListTemplatesQuerySchema)) query: ListTemplatesQuery,
  ): Promise<MessageTemplate[]> {
    return this.templates.list(query);
  }

  @Post('message-templates')
  @RequirePermission('communications.template.manage')
  create(
    @Body(new ZodPipe(MessageTemplateRequestSchema)) body: MessageTemplateRequest,
  ): Promise<MessageTemplate> {
    return this.templates.create(body);
  }

  @Put('message-templates/:id')
  @RequirePermission('communications.template.manage')
  update(
    @Param('id', id) templateId: string,
    @Body(new ZodPipe(MessageTemplateRequestSchema)) body: MessageTemplateRequest,
  ): Promise<MessageTemplate> {
    return this.templates.update(templateId, body);
  }

  @Post('message-templates/:id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('communications.template.manage')
  archive(@Param('id', id) templateId: string): Promise<MessageTemplate> {
    return this.templates.setActive(templateId, false);
  }

  @Post('message-templates/:id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('communications.template.manage')
  restore(@Param('id', id) templateId: string): Promise<MessageTemplate> {
    return this.templates.setActive(templateId, true);
  }

  @Post('jobs/:jobId/messages')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('communications.message.send')
  send(
    @Param('jobId', id) jobId: string,
    @Body(new ZodPipe(SendMessagesRequestSchema)) body: SendMessagesRequest,
  ): Promise<SendMessagesResult> {
    return this.sender.execute(jobId, body);
  }

  @Get('applications/:id/messages')
  @RequirePermission('applications.application.read')
  messages(@Param('id', id) applicationId: string): Promise<MessageItem[]> {
    return this.log.forApplication(applicationId);
  }
}
