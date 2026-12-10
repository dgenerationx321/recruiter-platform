import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { CalendarSyncProcessor } from './api/calendar-sync.processor';
import { CalendarSyncService } from './application/calendar-sync.service';
import { WorkerCalendarClients } from './application/worker-calendar-clients.service';

/** FR-PLT-08: two-way calendar sync, the writing half. */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.calendarSync })],
  providers: [WorkerCalendarClients, CalendarSyncService, CalendarSyncProcessor],
  exports: [CalendarSyncService],
})
export class CalendarSyncModule {}
