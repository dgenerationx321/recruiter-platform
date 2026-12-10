import { Module } from '@nestjs/common';
import { NotificationPreferencesController } from './api/notification-preferences.controller';
import { NotificationsController } from './api/notifications.controller';
import { MyNotificationsUseCase } from './application/my-notifications.usecase';
import { NotificationPreferences } from './application/notification-preferences.service';
import { NotificationsRepository } from './infra/notifications.repository';

/**
 * In-app notifications and channel preferences (FR-PLT-02, FR-CAN-09). The worker writes
 * notifications; people read them and choose their channels here.
 */
@Module({
  controllers: [NotificationsController, NotificationPreferencesController],
  providers: [NotificationsRepository, MyNotificationsUseCase, NotificationPreferences],
  exports: [NotificationPreferences],
})
export class NotificationsModule {}
