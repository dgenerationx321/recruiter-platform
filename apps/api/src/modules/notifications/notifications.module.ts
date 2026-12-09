import { Module } from '@nestjs/common';
import { NotificationsController } from './api/notifications.controller';
import { MyNotificationsUseCase } from './application/my-notifications.usecase';
import { NotificationsRepository } from './infra/notifications.repository';

/** In-app notifications (FR-PLT-02). The worker writes them; people read them here. */
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsRepository, MyNotificationsUseCase],
})
export class NotificationsModule {}
