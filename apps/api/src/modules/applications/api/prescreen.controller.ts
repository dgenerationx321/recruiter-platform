import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type InternalPreScreen,
  type PreScreenAnswerRequest,
  PreScreenAnswerRequestSchema,
  type PublicPreScreen,
  UlidSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { z } from 'zod';
import { RequirePermission } from '../../iam';
import { PreScreenUseCase } from '../application/prescreen.usecase';

/** Recruiters send the pre-screen chat and read what came back. */
@Controller('internal/applications/:id/prescreen')
export class InternalPreScreenController {
  constructor(private readonly prescreens: PreScreenUseCase) {}

  @Get()
  @RequirePermission('applications.application.read')
  /** Wrapped, because a bare null would go out as an empty body. */
  async get(
    @Param('id', new ZodPipe(UlidSchema)) id: string,
  ): Promise<{ preScreen: InternalPreScreen | null }> {
    return { preScreen: await this.prescreens.get(id) };
  }

  @Post()
  @RequirePermission('applications.application.move')
  send(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<InternalPreScreen> {
    return this.prescreens.send(id);
  }
}

const token = new ZodPipe(z.string().regex(/^[A-Za-z0-9_-]{20,64}$/));

/** The candidate's side: no sign-in, the link's secret is the credential. */
@Controller('public/prescreen/:token')
export class PublicPreScreenController {
  constructor(private readonly prescreens: PreScreenUseCase) {}

  @Public()
  @Get()
  view(@Param('token', token) value: string): Promise<PublicPreScreen> {
    return this.prescreens.view(value);
  }

  @Public()
  @Post('answers')
  @HttpCode(HttpStatus.OK)
  answer(
    @Param('token', token) value: string,
    @Body(new ZodPipe(PreScreenAnswerRequestSchema)) body: PreScreenAnswerRequest,
  ): Promise<PublicPreScreen> {
    return this.prescreens.answer(value, body);
  }
}
