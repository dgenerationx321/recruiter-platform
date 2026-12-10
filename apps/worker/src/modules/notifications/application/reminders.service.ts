import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import {
  alertLabel,
  formatPaise,
  INTERVIEW_REMINDER_HOURS,
  istToday,
  overdueStage,
  JOB_SEEKER_LIMITS,
  type JobAlertCriteria,
} from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import {
  interviewReminder,
  invoiceOverdue,
  jobAlertDigest,
  taskMessage,
} from '../domain/notification-plan';
import { PlatformSettings } from '../../../infra/infra.module';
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
    private readonly settings: PlatformSettings,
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
    sent += await this.sweepAlerts(now);
    sent += await this.sweepOverdueInvoices(now);
    return sent;
  }

  /** FR-ADM-09: reminders at 1, 7 and 30 days late, one per stage even if several passed. */
  private async sweepOverdueInvoices(now: Date): Promise<number> {
    let sent = 0;
    const today = istToday(now);
    for (const inv of await this.repository.overdueInvoices(
      new Date(`${today}T00:00:00.000Z`),
      BATCH,
    )) {
      if (!inv.dueDate) continue;
      const due = inv.dueDate.toISOString().slice(0, 10);
      const stage = overdueStage(due, today);
      if (stage <= inv.reminderStage) continue;
      if (!(await this.repository.claimInvoiceReminder(inv.id, inv.reminderStage, stage))) continue;
      const [client, finance] = await Promise.all([
        this.repository.clientAdmins(inv.clientOrgId),
        this.repository.staffWithRoles(['finance']),
      ]);
      const daysLate = Math.round(
        (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000,
      );
      await this.notify.send(
        invoiceOverdue(
          {
            id: inv.id,
            invoiceNo: inv.invoiceNo,
            clientName: inv.clientName,
            daysLate,
            balance: formatPaise(inv.balancePaise),
          },
          client,
          finance,
        ),
        `invoice.overdue:${inv.id}:${stage}`,
      );
      sent++;
    }
    return sent;
  }

  /** FR-CAN-10: each due alert sends the jobs posted since it last ran, if there are any. */
  private async sweepAlerts(now: Date): Promise<number> {
    let sent = 0;
    // An admin can switch job alerts off platform-wide (FR-ADM-12).
    if (!(await this.settings.features()).jobAlerts) return 0;
    for (const alert of await this.repository.dueAlerts(now, BATCH)) {
      if (!(await this.repository.claimAlert(alert.id, alert.lastSentAt, now))) continue;
      const criteria = alert.criteria as JobAlertCriteria;
      const since = alert.lastSentAt ?? new Date(now.getTime() - 7 * 86_400_000);
      const jobs = await this.repository.alertJobs(
        criteria,
        since,
        now,
        JOB_SEEKER_LIMITS.alertJobs,
      );
      if (jobs.length === 0) continue;
      const [to] = await this.repository.users([alert.userId]);
      if (!to) continue;
      const params = new URLSearchParams({
        ...(criteria.q ? { q: criteria.q } : {}),
        ...(criteria.location ? { location: criteria.location } : {}),
        sort: 'recent',
      });
      await this.notify.send(
        [
          jobAlertDigest(
            to,
            { label: alertLabel(criteria), searchPath: `/jobs?${params.toString()}` },
            jobs.map((j) => ({
              title: j.title,
              slug: j.slug,
              places: j.locations.map((l) => l.location.name),
            })),
          ),
        ],
        `job.alert:${alert.id}:${now.toISOString()}`,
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
