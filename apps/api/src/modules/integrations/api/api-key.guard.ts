import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ApiKeyScope } from '@recruit/contracts';
import type { Request } from 'express';
import { ApiKeyAuth, type PartnerCaller } from '../application/api-key-auth.service';

const SCOPE_KEY = 'partner:scope';

/** The scope a partner endpoint needs. Use with `@UseGuards(ApiKeyGuard)` and `@Public()`. */
export const ApiScope = (scope: ApiKeyScope) => SetMetadata(SCOPE_KEY, scope);

type PartnerRequest = Request & { partner?: PartnerCaller };

/** Lets a request through only with a live key that holds the endpoint's scope. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: ApiKeyAuth,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scope = this.reflector.getAllAndOverride<ApiKeyScope | undefined>(SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!scope) return false;
    const req = context.switchToHttp().getRequest<PartnerRequest>();
    req.partner = await this.auth.verify(req.headers.authorization, scope);
    return true;
  }
}

/** The calling partner, set by ApiKeyGuard. */
export const Partner = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const req = context.switchToHttp().getRequest<PartnerRequest>();
  if (!req.partner) throw new Error('Partner endpoints need ApiKeyGuard');
  return req.partner;
});
