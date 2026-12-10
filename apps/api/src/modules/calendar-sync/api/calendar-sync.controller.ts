import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  type BusyPerson,
  type BusyQuery,
  BusyQuerySchema,
  CALENDAR_SYNC_PROVIDERS,
  type CalendarConnectionItem,
  type CalendarSyncProvider,
  type StartCalendarConnectRequest,
  StartCalendarConnectSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import type { Response } from 'express';
import { z } from 'zod';
import { RequirePermission } from '../../iam';
import { CalendarConnectionsUseCase } from '../application/calendar-connections.usecase';

const provider = new ZodPipe(z.enum(CALENDAR_SYNC_PROVIDERS));

/** FR-PLT-08: the signed-in person's own calendar connections (any portal). */
@Controller('me/calendar-connections')
export class MyCalendarConnectionsController {
  constructor(private readonly calendars: CalendarConnectionsUseCase) {}

  @Get()
  list(): Promise<CalendarConnectionItem[]> {
    return this.calendars.list();
  }

  /** Busy times of interview panelists, to avoid clashes when proposing slots. */
  @Get('busy')
  @RequirePermission('interviews.interview.manage')
  busy(@Query(new ZodPipe(BusyQuerySchema)) query: BusyQuery): Promise<BusyPerson[]> {
    return this.calendars.busy(query);
  }

  @Post(':provider')
  @HttpCode(HttpStatus.OK)
  start(
    @Param('provider', provider) p: CalendarSyncProvider,
    @Body(new ZodPipe(StartCalendarConnectSchema)) body: StartCalendarConnectRequest,
  ): Promise<{ authUrl: string }> {
    return this.calendars.start(p, body.returnTo);
  }

  @Delete(':provider')
  @HttpCode(HttpStatus.NO_CONTENT)
  disconnect(@Param('provider', provider) p: CalendarSyncProvider): Promise<void> {
    return this.calendars.disconnect(p);
  }
}

const callbackQuery = new ZodPipe(
  z.object({
    code: z.string().max(4_000).optional(),
    state: z.string().max(200).optional(),
    error: z.string().max(200).optional(),
  }),
);

/** Where Google or Microsoft send the person back after they grant access. */
@Controller('public/calendar-oauth')
export class CalendarOAuthController {
  constructor(private readonly calendars: CalendarConnectionsUseCase) {}

  @Public()
  @Get(':provider/callback')
  async callback(
    @Param('provider', provider) p: CalendarSyncProvider,
    @Query(callbackQuery) query: { code?: string; state?: string; error?: string },
    @Res() res: Response,
  ): Promise<void> {
    res.redirect(HttpStatus.FOUND, await this.calendars.callback(p, query));
  }
}
