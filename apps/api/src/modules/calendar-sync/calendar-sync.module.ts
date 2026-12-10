import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { IamModule } from '../iam';
import {
  CalendarOAuthController,
  MyCalendarConnectionsController,
} from './api/calendar-sync.controller';
import { CalendarClients } from './application/calendar-clients.service';
import { CalendarConnectionsUseCase } from './application/calendar-connections.usecase';

/** FR-PLT-08: two-way sync with people's own Google and Microsoft calendars. */
@Module({
  imports: [IamModule, ActivityAuditModule],
  controllers: [MyCalendarConnectionsController, CalendarOAuthController],
  providers: [CalendarClients, CalendarConnectionsUseCase],
})
export class CalendarSyncModule {}
