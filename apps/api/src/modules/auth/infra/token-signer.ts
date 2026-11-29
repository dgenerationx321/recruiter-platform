import { Injectable } from '@nestjs/common';
import type { UserType } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import { errors, jwtVerify, SignJWT } from 'jose';
import type { ApiEnv } from '../../../config/env';
import { SESSION_POLICY } from '../domain/auth-policy';

const ISSUER = 'recruit-api';
const ACCESS_AUDIENCE = 'recruit';

export interface AccessClaims {
  userId: string;
  sessionId: string;
  userType: UserType;
  orgId: string | null;
}

/** Short-lived tokens for the steps between password and session (2FA challenge and setup). */
export type StepKind = 'mfa_challenge' | 'mfa_setup';

export interface StepClaims {
  userId: string;
}

/**
 * HS256 JWTs. Access tokens and step tokens use different audiences, so one can never be
 * accepted as the other.
 */
@Injectable()
export class TokenSigner {
  private readonly key: Uint8Array;

  constructor(@InjectEnv() env: ApiEnv) {
    this.key = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
  }

  async signAccess(claims: AccessClaims): Promise<{ token: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + SESSION_POLICY.accessTokenSeconds * 1000);
    const token = await new SignJWT({
      sid: claims.sessionId,
      ut: claims.userType,
      org: claims.orgId,
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.userId)
      .setIssuer(ISSUER)
      .setAudience(ACCESS_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.key);
    return { token, expiresAt };
  }

  /** Returns the claims, or null for anything invalid or expired. */
  async verifyAccess(token: string): Promise<AccessClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: ACCESS_AUDIENCE,
        algorithms: ['HS256'],
      });
      const { sub, sid, ut, org } = payload;
      if (typeof sub !== 'string' || typeof sid !== 'string' || typeof ut !== 'string') return null;
      if (!['internal', 'client', 'candidate'].includes(ut)) return null;
      return {
        userId: sub,
        sessionId: sid,
        userType: ut as UserType,
        orgId: typeof org === 'string' ? org : null,
      };
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  }

  async signStep(kind: StepKind, claims: StepClaims): Promise<string> {
    const seconds =
      kind === 'mfa_challenge'
        ? SESSION_POLICY.mfaChallengeSeconds
        : SESSION_POLICY.mfaSetupSeconds;
    return new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.userId)
      .setIssuer(ISSUER)
      .setAudience(`${ACCESS_AUDIENCE}:step:${kind}`)
      .setIssuedAt()
      .setExpirationTime(`${seconds}s`)
      .sign(this.key);
  }

  async verifyStep(kind: StepKind, token: string): Promise<StepClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: `${ACCESS_AUDIENCE}:step:${kind}`,
        algorithms: ['HS256'],
      });
      return typeof payload.sub === 'string' ? { userId: payload.sub } : null;
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  }
}
