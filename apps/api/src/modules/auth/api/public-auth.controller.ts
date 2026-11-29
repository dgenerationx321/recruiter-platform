import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import {
  type AuthResult,
  type LoginMethodsResponse,
  type OtpSendRequest,
  OtpSendRequestSchema,
  type OtpSendResponse,
  type OtpVerifyRequest,
  OtpVerifyRequestSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import type { Response } from 'express';
import { GetLoginMethodsUseCase } from '../application/get-login-methods.usecase';
import { SendLoginOtpUseCase } from '../application/send-login-otp.usecase';
import { VerifyLoginOtpUseCase } from '../application/verify-login-otp.usecase';
import { AuthResponder } from './auth-responder';

/** Candidate sign-in (FR-CAN-01). Channels follow the admin's candidate-login setting. */
@Public()
@Controller('public/auth')
export class PublicAuthController {
  constructor(
    private readonly getLoginMethods: GetLoginMethodsUseCase,
    private readonly sendOtp: SendLoginOtpUseCase,
    private readonly verifyOtp: VerifyLoginOtpUseCase,
    private readonly responder: AuthResponder,
  ) {}

  @Get('methods')
  methods(): Promise<LoginMethodsResponse> {
    return this.getLoginMethods.execute();
  }

  @Post('otp/send')
  @HttpCode(HttpStatus.ACCEPTED)
  send(@Body(new ZodPipe(OtpSendRequestSchema)) body: OtpSendRequest): Promise<OtpSendResponse> {
    return this.sendOtp.execute(body);
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  async verify(
    @Body(new ZodPipe(OtpVerifyRequestSchema)) body: OtpVerifyRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    return this.responder.send(res, await this.verifyOtp.execute(body));
  }
}
