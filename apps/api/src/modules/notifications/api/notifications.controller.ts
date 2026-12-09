import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  type MarkNotificationsReadRequest,
  MarkNotificationsReadRequestSchema,
  type NotificationList,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { MyNotificationsUseCase } from '../application/my-notifications.usecase';

/** The signed-in person's notifications (FR-PLT-02). Anyone signed in; only their own. */
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: MyNotificationsUseCase) {}

  @Get()
  list(): Promise<NotificationList> {
    return this.notifications.list();
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  markRead(
    @Body(new ZodPipe(MarkNotificationsReadRequestSchema)) body: MarkNotificationsReadRequest,
  ): Promise<NotificationList> {
    return this.notifications.markRead(body);
  }
}
