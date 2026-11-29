import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { IamModule } from '../iam';
import { SettingsModule } from '../settings';
import { AdminUsersController } from './api/admin-users.controller';
import { ClientUsersController } from './api/client-users.controller';
import { AuthCookies } from './api/auth-cookies';
import { AuthResponder } from './api/auth-responder';
import { AuthController } from './api/auth.controller';
import { AuthGuard } from './api/auth.guard';
import { CsrfGuard } from './api/csrf.guard';
import { PublicAuthController } from './api/public-auth.controller';
import { AcceptInviteUseCase } from './application/accept-invite.usecase';
import { ConfirmMfaSetupUseCase } from './application/confirm-mfa-setup.usecase';
import { GetLoginMethodsUseCase } from './application/get-login-methods.usecase';
import { GetMeUseCase } from './application/get-me.usecase';
import { InviteUserUseCase } from './application/invite-user.usecase';
import { LinkChallengeService } from './application/link-challenge.service';
import { ListSessionsUseCase } from './application/list-sessions.usecase';
import { ListUsersUseCase } from './application/list-users.usecase';
import { LoginWithPasswordUseCase } from './application/login-with-password.usecase';
import { LogoutUseCase } from './application/logout.usecase';
import { PasswordStepService } from './application/password-step.service';
import { RefreshSessionUseCase } from './application/refresh-session.usecase';
import { RequestPasswordResetUseCase } from './application/request-password-reset.usecase';
import { ResendInviteUseCase } from './application/resend-invite.usecase';
import { ResetPasswordUseCase } from './application/reset-password.usecase';
import { ResetUserMfaUseCase } from './application/reset-user-mfa.usecase';
import { RevokeAllSessionsUseCase } from './application/revoke-all-sessions.usecase';
import { RevokeSessionUseCase } from './application/revoke-session.usecase';
import { SendLoginOtpUseCase } from './application/send-login-otp.usecase';
import { SessionService } from './application/session.service';
import { StartMfaSetupUseCase } from './application/start-mfa-setup.usecase';
import { UpdateUserUseCase } from './application/update-user.usecase';
import { UserDirectory } from './application/user-directory.service';
import { VerifyLoginOtpUseCase } from './application/verify-login-otp.usecase';
import { VerifyMfaUseCase } from './application/verify-mfa.usecase';
import { AuthRepository } from './infra/auth.repository';
import { PasswordHasher } from './infra/password-hasher';
import { RevokedSessions } from './infra/revoked-sessions';
import { TokenSigner } from './infra/token-signer';
import { Totp } from './infra/totp';

/**
 * Identity: users, credentials, sessions, one-time codes and links, and internal user
 * administration (FR-PLT-01, FR-CAN-01, FR-ADM-03). RBAC lives in the iam module.
 */
@Module({
  imports: [IamModule, SettingsModule, ActivityAuditModule],
  controllers: [AuthController, PublicAuthController, AdminUsersController, ClientUsersController],
  providers: [
    AuthRepository,
    PasswordHasher,
    RevokedSessions,
    TokenSigner,
    Totp,
    AuthCookies,
    AuthResponder,
    AuthGuard,
    CsrfGuard,
    SessionService,
    PasswordStepService,
    LinkChallengeService,
    LoginWithPasswordUseCase,
    VerifyMfaUseCase,
    StartMfaSetupUseCase,
    ConfirmMfaSetupUseCase,
    SendLoginOtpUseCase,
    VerifyLoginOtpUseCase,
    RefreshSessionUseCase,
    LogoutUseCase,
    GetMeUseCase,
    GetLoginMethodsUseCase,
    ListSessionsUseCase,
    RevokeSessionUseCase,
    RevokeAllSessionsUseCase,
    AcceptInviteUseCase,
    RequestPasswordResetUseCase,
    ResetPasswordUseCase,
    InviteUserUseCase,
    ResendInviteUseCase,
    ListUsersUseCase,
    UpdateUserUseCase,
    ResetUserMfaUseCase,
    UserDirectory,
  ],
  exports: [
    AuthGuard,
    CsrfGuard,
    UserDirectory,
    InviteUserUseCase,
    ListUsersUseCase,
    UpdateUserUseCase,
    ResendInviteUseCase,
    ResetUserMfaUseCase,
  ],
})
export class AuthModule {}
