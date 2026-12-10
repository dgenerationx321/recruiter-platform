import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  type NotificationPreferences as Preferences,
  NotificationPreferencesSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { NotificationPreferences } from '../application/notification-preferences.service';

/** FR-CAN-09: the signed-in person chooses their channels. Anyone signed in; only their own. */
@Controller('me/notification-preferences')
export class NotificationPreferencesController {
  constructor(private readonly preferences: NotificationPreferences) {}

  @Get()
  get(): Promise<Preferences> {
    return this.preferences.mine();
  }

  @Put()
  save(@Body(new ZodPipe(NotificationPreferencesSchema)) body: Preferences): Promise<Preferences> {
    return this.preferences.saveMine(body);
  }
}
