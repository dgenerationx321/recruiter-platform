import { Injectable, PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/**
 * Validates and transforms a request part with a schema from @recruit/contracts:
 * `@Body(new ZodPipe(LoginRequestSchema)) body: LoginRequest`.
 * A ZodError becomes a 400 VALIDATION_FAILED envelope via the global exception filter.
 */
@Injectable()
export class ZodPipe<TSchema extends z.ZodType> implements PipeTransform<
  unknown,
  z.infer<TSchema>
> {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown): z.infer<TSchema> {
    return this.schema.parse(value);
  }
}
