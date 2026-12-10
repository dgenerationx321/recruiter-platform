import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { INTERVIEW_REMINDER_HOURS } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { interviewReminder, taskMessage } from '../domain/notification-plan';
import { NotifyRepository } from '../infra/notify-repository';
import { NotifyUseCase } from './notify.usecase';

const BATCH = 100;

/**
 * FR-REC-15: a sweep, every REMINDER_POLL_MS, that reminds people of tasks that fell due and of
 * interviews starting within a day. Each reminder is claimed before it is sent, so several
 * worker instances never send one twice.
 */
@Injectable()
export class RemindersService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RemindersService.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly repository: NotifyRepository,
    private readonly notify: NotifyUseCase,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule(this.env.REMINDER_POLL_MS);
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.running;
  }

  /** One pass; returns how many reminders went out. Exposed for tests. */
  async sweep(now = new Date()): Promise<number> {
    let sent = 0;
    for (const task of await this.repository.dueTasks(now, BATCH)) {
      if (!(await this.repository.claimTaskReminder(task.id))) continue;
      const [to] = await this.repository.users([task.assigneeId]);
      if (!to) continue;
      const subject =
        task.subjectType && task.subjectId
          ? await this.repository.subject(task.subjectType, task.subjectId)
          : null;
      await this.notify.send(
        [
          taskMessage(
            to,
            { title: task.title, dueAt: task.dueAt, link: subject?.internal ?? null },
            'task.due',
            null,
          ),
        ],
        `task.due:${task.id}`,
      );
      sent++;
    }
    const until = new Date(now.getTime() + INTERVIEW_REMINDER_HOURS * 3_600_000);
    for (const id of await this.repository.upcomingInterviews(now, until, BATCH)) {
      if (!(await this.repository.claimInterviewReminder(id))) continue;
      const iv = await this.repository.interview(id);
      const ctx = iv ? await this.repository.application(iv.applicationId) : null;
      if (!iv || !ctx) continue;
      await this.notify.send(
        interviewReminder(ctx, iv, await this.repository.users(iv.panelIds)),
        `interview.reminder:${id}`,
      );
      sent++;
    }
    return sent;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.sweep()
        .then((count) => {
          if (count > 0) this.logger.log(`Sent ${count} reminder(s)`);
        })
        .catch((error: Error) => this.logger.error(`Reminder sweep failed: ${error.message}`))
        .finally(() => this.schedule(this.env.REMINDER_POLL_MS));
    }, delayMs);
  }
}
