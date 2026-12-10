import { Controller, Delete, Get, Header, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import type { CalendarFeedCreated, CalendarFeedStatus } from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { z } from 'zod';
import { CalendarFeedUseCase } from '../application/calendar-feed.usecase';

/** The signed-in person's calendar link (any portal). */
@Controller('me/calendar-feed')
export class MyCalendarFeedController {
  constructor(private readonly feeds: CalendarFeedUseCase) {}

  @Get()
  status(): Promise<CalendarFeedStatus> {
    return this.feeds.status();
  }

  @Post()
  create(): Promise<CalendarFeedCreated> {
    return this.feeds.create();
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(): Promise<void> {
    return this.feeds.revoke();
  }
}

const feedFile = new ZodPipe(
  z
    .string()
    .regex(/^[A-Za-z0-9_-]{20,64}\.ics$/)
    .transform((f) => f.slice(0, -4)),
);

/** What calendar apps fetch. The secret in the path is the only credential. */
@Controller('public/calendar')
export class PublicCalendarController {
  constructor(private readonly feeds: CalendarFeedUseCase) {}

  @Public()
  @Get(':file')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'private, max-age=300')
  feed(@Param('file', feedFile) token: string): Promise<string> {
    return this.feeds.feed(token);
  }
}
