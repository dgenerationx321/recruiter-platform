import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ClientDashboard,
  CommonErrorCode,
  type InternalDashboard,
  istToday,
  SLA_HOURS,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { currentScope } from '../../iam';
import { ClientDirectory } from '../../organizations';
import { ReportsRepository } from '../infra/reports.repository';
import { istDayBounds } from './period';

const forbidden = () =>
  new AppError(CommonErrorCode.FORBIDDEN, 'This is not available to you', {
    status: HttpStatus.FORBIDDEN,
  });

/** FR-REC-01 (the recruiter's home) and FR-CLI-12 (the client's home). */
@Injectable()
export class DashboardsUseCase {
  constructor(
    private readonly repository: ReportsRepository,
    private readonly clients: ClientDirectory,
  ) {}

  async internal(): Promise<InternalDashboard> {
    const actor = RequestContext.requireActor();
    if (actor.userType !== 'internal') throw forbidden();
    const orgId = await this.clients.platformOrgId();
    const now = new Date();
    const { dayEnd, weekStart } = istDayBounds(now);
    const jobs = await this.repository.myOpenJobs(orgId, actor.userId);
    const ids = jobs.map((j) => j.id);
    const [active, submitted, [dueToday, overdue], followUps, mine, interviews] = await Promise.all(
      [
        this.repository.activeCounts(ids),
        this.repository.submissionCounts(ids),
        this.repository.taskCounts(orgId, actor.userId, now, dayEnd),
        this.repository.followUpsDue(
          orgId,
          actor.userId,
          new Date(`${istToday(now)}T00:00:00.000Z`),
        ),
        this.repository.submittedSince(orgId, actor.userId, weekStart),
        this.repository.interviewsForAssignee(
          orgId,
          actor.userId,
          now,
          new Date(now.getTime() + 7 * 86_400_000),
        ),
      ],
    );
    const slaCutoff = now.getTime() - SLA_HOURS.firstSubmission * 3_600_000;
    return {
      myJobs: jobs.map((j) => ({
        id: j.id,
        title: j.title,
        clientName: j.clientOrg.name,
        active: active.get(j.id) ?? 0,
        submitted: submitted.get(j.id) ?? 0,
        slaBreached:
          j.status === 'live' &&
          j.publishedAt !== null &&
          j.publishedAt.getTime() < slaCutoff &&
          !submitted.get(j.id),
      })),
      tasks: { dueToday, overdue },
      followUpsDue: followUps,
      submittedThisWeek: mine,
      qcWaiting:
        currentScope('screening.qc.decide') !== undefined
          ? await this.repository.qcWaiting(orgId)
          : null,
      interviewsThisWeek: interviews,
    };
  }

  async client(): Promise<ClientDashboard> {
    const actor = RequestContext.requireActor();
    if (actor.userType !== 'client' || !actor.orgId) throw forbidden();
    const orgId = await this.clients.platformOrgId();
    const now = new Date();
    const c = await this.repository.clientCounts(
      orgId,
      actor.orgId,
      now,
      new Date(now.getTime() + 7 * 86_400_000),
      // An interviewer counts only the rounds on their panel.
      currentScope('interviews.feedback.create') === 'own' ? actor.userId : undefined,
    );
    return {
      openJobs: c.openJobs,
      awaitingReview: c.awaiting,
      interviewsThisWeek: c.interviews,
      hires: c.hires,
      funnel: [
        { label: 'Submitted', count: c.submitted },
        { label: 'Shortlisted', count: c.shortlisted },
        { label: 'Interviewed', count: c.interviewed },
        { label: 'Offered', count: c.offered },
        { label: 'Joined', count: c.hires },
      ],
    };
  }
}
