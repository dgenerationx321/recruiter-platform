import { Processor, WorkerHost } from '@nestjs/bullmq';
import { type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import {
  CalendarSyncService,
  type CalendarSyncOutcome,
} from '../application/calendar-sync.service';

type CalendarJob =
  | OutboxJobData<'interview.scheduled'>
  | OutboxJobData<'interview.cancelled'>
  | OutboxJobData<'calendar.connected'>;

/** FR-PLT-08: interview changes and new connections, written to people's calendars. */
@Processor(QUEUES.calendarSync, { concurrency: 3 })
export class CalendarSyncProcessor extends WorkerHost {
  constructor(private readonly sync: CalendarSyncService) {
    super();
  }

  async process(job: Job<CalendarJob>): Promise<CalendarSyncOutcome> {
    const data = job.data;
    return RequestContext.run({ requestId: data.requestId ?? `job-${job.id ?? 'unknown'}` }, () => {
      if (data.eventType === 'calendar.connected') {
        return this.sync.connected(data.payload.connectionId);
      }
      return this.sync.interviewChanged(data.payload.interviewId);
    });
  }
}
