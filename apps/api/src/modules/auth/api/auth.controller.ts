import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  type AcceptInviteRequest,
  AcceptInviteRequestSchema,
  type AuthResult,
  type ForgotPasswordRequest,
  ForgotPasswordRequestSchema,
  type LoginRequest,
  LoginRequestSchema,
  type MeResponse,
  type MfaConfirmRequest,
  MfaConfirmRequestSchema,
  type MfaSetupRequest,
  MfaSetupRequestSchema,
  type MfaSetupResponse,
  type MfaVerifyRequest,
  MfaVerifyRequestSchema,
  type ResetPasswordRequest,
  ResetPasswordRequestSchema,
  type SessionSummary,
  UlidSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import type { Request, Response } from 'express';
import { AcceptInviteUseCase } from '../application/accept-invite.usecase';
import { ConfirmMfaSetupUseCase } from '../application/confirm-mfa-setup.usecase';
import { GetMeUseCase } from '../application/get-me.usecase';
import { ListSessionsUseCase } from '../application/list-sessions.usecase';
import { LoginWithPasswordUseCase } from '../application/login-with-password.usecase';
import { LogoutUseCase } from '../application/logout.usecase';
import { RefreshSessionUseCase } from '../application/refresh-session.usecase';
import { RequestPasswordResetUseCase } from '../application/request-password-reset.usecase';
import { ResetPasswordUseCase } from '../application/reset-password.usecase';
import { RevokeAllSessionsUseCase } from '../application/revoke-all-sessions.usecase';
import { RevokeSessionUseCase } from '../application/revoke-session.usecase';
import { StartMfaSetupUseCase } from '../application/start-mfa-setup.usecase';
import { VerifyMfaUseCase } from '../application/verify-mfa.usecase';
import { AuthCookies, COOKIES } from './auth-cookies';
import { AuthResponder } from './auth-responder';

function refreshCookie(req: Request): string | undefined {
  return (req.cookies as Record<string, string | undefined> | undefined)?.[COOKIES.refresh];
}

/** Sign-in, 2FA, sessions and password flows for staff and client users (FR-PLT-01). */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginWithPassword: LoginWithPasswordUseCase,
    private readonly verifyMfa: VerifyMfaUseCase,
    private readonly startMfaSetup: StartMfaSetupUseCase,
    private readonly confirmMfaSetup: ConfirmMfaSetupUseCase,
    private readonly refreshSession: RefreshSessionUseCase,
    private readonly logoutUseCase: LogoutUseCase,
    private readonly getMe: GetMeUseCase,
    private readonly listSessions: ListSessionsUseCase,
    private readonly revokeSession: RevokeSessionUseCase,
    private readonly revokeAllSessions: RevokeAllSessionsUseCase,
    private readonly acceptInvite: AcceptInviteUseCase,
    private readonly requestPasswordReset: RequestPasswordResetUseCase,
    private readonly resetPasswordUseCase: ResetPasswordUseCase,
    private readonly responder: AuthResponder,
    private readonly cookies: AuthCookies,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodPipe(LoginRequestSchema)) body: LoginRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    return this.responder.send(res, await this.loginWithPassword.execute(body));
  }

  @Public()
  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  async mfaVerify(
    @Body(new ZodPipe(MfaVerifyRequestSchema)) body: MfaVerifyRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    return this.responder.send(res, await this.verifyMfa.execute(body));
  }

  @Public()
  @Post('mfa/setup')
  @HttpCode(HttpStatus.OK)
  mfaSetup(
    @Body(new ZodPipe(MfaSetupRequestSchema)) body: MfaSetupRequest,
  ): Promise<MfaSetupResponse> {
    return this.startMfaSetup.execute(body);
  }

  @Public()
  @Post('mfa/confirm')
  @HttpCode(HttpStatus.OK)
  async mfaConfirm(
    @Body(new ZodPipe(MfaConfirmRequestSchema)) body: MfaConfirmRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    return this.responder.send(res, await this.confirmMfaSetup.execute(body));
  }

  /** Rotates the refresh cookie; public because the access token may already have expired. */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    try {
      const session = await this.refreshSession.execute(refreshCookie(req));
      return this.responder.send(res, { kind: 'session', session });
    } catch (error) {
      // A dead session should not leave stale cookies behind; a refresh race should keep them.
      if ((error as { code?: string }).code !== 'REFRESH_CONFLICT') this.cookies.clear(res);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.logoutUseCase.execute(refreshCookie(req));
    this.cookies.clear(res);
  }

  @Get('me')
  me(): Promise<MeResponse> {
    return this.getMe.execute();
  }

  @Get('sessions')
  sessions(): Promise<SessionSummary[]> {
    return this.listSessions.execute();
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSession(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<void> {
    await this.revokeSession.execute(id);
  }

  /** Logout-all: ends every session including this one. */
  @Post('sessions/revoke-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeAll(@Res({ passthrough: true }) res: Response): Promise<void> {
    await this.revokeAllSessions.execute();
    this.cookies.clear(res);
  }

  @Public()
  @Post('invites/accept')
  @HttpCode(HttpStatus.OK)
  async acceptInviteLink(
    @Body(new ZodPipe(AcceptInviteRequestSchema)) body: AcceptInviteRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResult> {
    return this.responder.send(res, await this.acceptInvite.execute(body));
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(
    @Body(new ZodPipe(ForgotPasswordRequestSchema)) body: ForgotPasswordRequest,
  ): Promise<void> {
    await this.requestPasswordReset.execute(body);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Body(new ZodPipe(ResetPasswordRequestSchema)) body: ResetPasswordRequest,
  ): Promise<void> {
    await this.resetPasswordUseCase.execute(body);
  }
}
