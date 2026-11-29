import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'recruit:isPublic';

/**
 * Marks a route or controller as reachable without signing in. Every other route requires an
 * authenticated user (the API's global auth guard denies by default).
 */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
