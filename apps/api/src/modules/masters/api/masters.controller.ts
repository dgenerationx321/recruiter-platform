import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  type MasterLookupQuery,
  MasterLookupQuerySchema,
  type MasterOption,
  type MasterType,
  MasterTypeSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { LookupMastersUseCase } from '../application/lookup-masters.usecase';

/**
 * Typeahead for any signed-in user (staff, client or candidate): master data is not sensitive and
 * every portal has pickers. Anonymous job-board filters will get their own cached endpoint.
 */
@Controller('masters/:type')
export class MastersController {
  constructor(private readonly lookupMasters: LookupMastersUseCase) {}

  @Get()
  lookup(
    @Param('type', new ZodPipe(MasterTypeSchema)) type: MasterType,
    @Query(new ZodPipe(MasterLookupQuerySchema)) query: MasterLookupQuery,
  ): Promise<MasterOption[]> {
    return this.lookupMasters.execute(type, query);
  }
}
