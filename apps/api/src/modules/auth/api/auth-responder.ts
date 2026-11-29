import { Injectable } from '@nestjs/common';
import type { AuthResult } from '@recruit/contracts';
import type { Response } from 'express';
import type { AuthOutcome } from '../application/session.service';
import { AuthCookies } from './auth-cookies';

/** Turns a use-case outcome into the HTTP answer: cookies for a session, a step token otherwise. */
@Injectable()
export class AuthResponder {
  constructor(private readonly cookies: AuthCookies) {}

  send(res: Response, outcome: AuthOutcome): AuthResult {
    if (outcome.kind === 'step') return outcome.result;
    this.cookies.set(res, outcome.session);
    res.setHeader('Cache-Control', 'no-store');
    return { status: 'authenticated', user: outcome.session.user };
  }
}
