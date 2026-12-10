import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  type FileDownload,
  type InternalVoiceInterview,
  type PublicVoiceInterview,
  type SendVoiceInterviewRequest,
  SendVoiceInterviewSchema,
  UlidSchema,
  VOICE_LIMITS,
  VoiceAnswerMetaSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { z } from 'zod';
import type { IncomingFile } from '../../files';
import { RequirePermission } from '../../iam';
import { VoiceInterviewsUseCase } from '../application/voice-interviews.usecase';

const id = new ZodPipe(UlidSchema);

/** Recruiters send a voice interview and listen to what came back. */
@Controller('internal/applications/:id/voice-interview')
export class InternalVoiceInterviewController {
  constructor(private readonly voice: VoiceInterviewsUseCase) {}

  /** Wrapped, because a bare null would go out as an empty body. */
  @Get()
  @RequirePermission('applications.application.read')
  async get(
    @Param('id', id) appId: string,
  ): Promise<{ voiceInterview: InternalVoiceInterview | null }> {
    return { voiceInterview: await this.voice.get(appId) };
  }

  @Post()
  @RequirePermission('applications.application.move')
  async send(
    @Param('id', id) appId: string,
    @Body(new ZodPipe(SendVoiceInterviewSchema)) body: SendVoiceInterviewRequest,
  ): Promise<{ voiceInterview: InternalVoiceInterview | null }> {
    return { voiceInterview: await this.voice.send(appId, body) };
  }

  @Get('answers/:answerId/audio')
  @RequirePermission('applications.application.read')
  listen(
    @Param('id', id) appId: string,
    @Param('answerId', id) answerId: string,
  ): Promise<FileDownload> {
    return this.voice.listen(appId, answerId);
  }
}

const token = new ZodPipe(z.string().regex(/^[A-Za-z0-9_-]{20,64}$/));
const questionNo = new ZodPipe(z.coerce.number().int().min(1).max(VOICE_LIMITS.questions));

const AnswerUpload = FileInterceptor('file', {
  limits: { fileSize: VOICE_LIMITS.answerBytes, files: 1, fields: 5 },
});

/** The candidate's side: no sign-in, the link's secret is the credential. */
@Controller('public/voice/:token')
export class PublicVoiceInterviewController {
  constructor(private readonly voice: VoiceInterviewsUseCase) {}

  @Public()
  @Get()
  view(@Param('token', token) value: string): Promise<PublicVoiceInterview> {
    return this.voice.view(value);
  }

  @Public()
  @Post('answers/:no')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(AnswerUpload)
  answer(
    @Param('token', token) value: string,
    @Param('no', questionNo) no: number,
    @Body(new ZodPipe(VoiceAnswerMetaSchema)) body: z.output<typeof VoiceAnswerMetaSchema>,
    @UploadedFile() file: IncomingFile | undefined,
  ): Promise<PublicVoiceInterview> {
    return this.voice.answer(value, no, body.durationSec, file);
  }

  @Public()
  @Post('complete')
  @HttpCode(HttpStatus.OK)
  complete(@Param('token', token) value: string): Promise<PublicVoiceInterview> {
    return this.voice.complete(value);
  }
}
