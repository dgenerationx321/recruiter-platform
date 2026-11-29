import { Injectable } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import { generateSecret, generateURI, verifySync } from 'otplib';
import type { ApiEnv } from '../../../config/env';

export interface TotpCheck {
  valid: boolean;
  /** Time step of the accepted code; store it to reject replays. */
  timeStep?: number;
}

/** RFC 6238 TOTP (30 s steps, 6 digits, SHA-1) as used by Google/Microsoft Authenticator. */
@Injectable()
export class Totp {
  constructor(@InjectEnv() private readonly env: ApiEnv) {}

  generateSecret(): string {
    return generateSecret();
  }

  uri(secret: string, accountLabel: string): string {
    return generateURI({ issuer: this.env.AUTH_TOTP_ISSUER, label: accountLabel, secret });
  }

  /**
   * Accepts the current code and one step either side (clock drift), but never a step at or
   * before `lastAcceptedStep`, so a code cannot be used twice.
   */
  verify(secret: string, code: string, lastAcceptedStep: bigint | null): TotpCheck {
    const result = verifySync({
      secret,
      token: code,
      epochTolerance: 30,
      ...(lastAcceptedStep !== null ? { afterTimeStep: Number(lastAcceptedStep) } : {}),
    });
    if (!result.valid) return { valid: false };
    const timeStep = 'timeStep' in result ? result.timeStep : undefined;
    return timeStep !== undefined ? { valid: true, timeStep } : { valid: true };
  }
}
