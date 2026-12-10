import { Body, Controller, Get, Param, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  type Conversation,
  CONVERSATION_LIMITS,
  type ConversationSummary,
  type FileDownload,
  type PostMessageRequest,
  PostMessageRequestSchema,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import type { IncomingFile } from '../../files';
import { RequirePermission } from '../../iam';
import { ConversationsUseCase } from '../application/conversations.usecase';

const id = new ZodPipe(UlidSchema);
// One spare byte so an over-limit file reaches FileStore and gets its proper error.
const Attachment = FileInterceptor('file', {
  limits: { fileSize: CONVERSATION_LIMITS.attachmentBytes + 1, files: 1 },
});

/** FR-CAN-14: the candidate's side of their conversations. */
@Controller('candidate')
export class CandidateConversationsController {
  constructor(private readonly conversations: ConversationsUseCase) {}

  @Get('conversations')
  @RequirePermission('candidates.self.manage')
  list(): Promise<ConversationSummary[]> {
    return this.conversations.mine();
  }

  @Get('applications/:id/conversation')
  @RequirePermission('candidates.self.manage')
  thread(@Param('id', id) applicationId: string): Promise<Conversation> {
    return this.conversations.candidateThread(applicationId);
  }

  @Post('applications/:id/conversation')
  @RequirePermission('candidates.self.manage')
  @UseInterceptors(Attachment)
  post(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(PostMessageRequestSchema)) body: PostMessageRequest,
    @UploadedFile() file: IncomingFile | undefined,
  ): Promise<Conversation> {
    return this.conversations.candidatePost(applicationId, body, file);
  }

  @Get('conversation-files/:id')
  @RequirePermission('candidates.self.manage')
  download(@Param('id', id) messageId: string): Promise<FileDownload> {
    return this.conversations.candidateDownload(messageId);
  }
}

/** FR-CAN-14: our team's side; job scope is checked per application. */
@Controller('internal')
export class InternalConversationsController {
  constructor(private readonly conversations: ConversationsUseCase) {}

  @Get('applications/:id/conversation')
  @RequirePermission('applications.application.read')
  thread(@Param('id', id) applicationId: string): Promise<Conversation> {
    return this.conversations.teamThread(applicationId);
  }

  @Post('applications/:id/conversation')
  @RequirePermission('communications.message.send')
  @UseInterceptors(Attachment)
  post(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(PostMessageRequestSchema)) body: PostMessageRequest,
    @UploadedFile() file: IncomingFile | undefined,
  ): Promise<Conversation> {
    return this.conversations.teamPost(applicationId, body, file);
  }

  @Get('conversation-files/:id')
  @RequirePermission('applications.application.read')
  download(@Param('id', id) messageId: string): Promise<FileDownload> {
    return this.conversations.teamDownload(messageId);
  }
}
