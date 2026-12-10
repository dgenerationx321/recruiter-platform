import { HttpStatus, Injectable } from '@nestjs/common';
import {
  APPLICATION_STAGES,
  CommonErrorCode,
  type FunnelReport,
  type JobAgeingReport,
  type OfferReport,
  type PersonRef,
  type ProductivityReport,
  type ReportRange,
  SLA_HOURS,
  type SlaReport,
  STAGE_DEFINITIONS,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { UserDirectory } from '../../auth';
import { JobGate } from '../../jobs';
import { MasterRefs } from '../../masters';
import { ClientDirectory } from '../../organizations';
import { type JobFilter, ReportsRepository } from '../infra/reports.repository';
import { pct, periodOf } from './period';

const HOUR = 3_600_000;
const AGE_BUCKETS = [
  { label: 'Under a week', minDays: 0, maxDays: 7 },
  { label: '1–2 weeks', minDays: 8, maxDays: 15 },
  { label: '2–4 weeks', minDays: 16, maxDays: 30 },
  { label: '1–2 months', minDays: 31, maxDays: 60 },
  { label: 'Over 2 months', minDays: 61, maxDays: null },
] as const;

/**
 * Reports from the catalogue (docs/prd.md §7.2): the funnel (1), recruiter productivity (3),
 * offer and joining (8), SLA compliance (10) and job ageing (11). Each covers the jobs the
 * person reaches with reports.report.read: all for admins and finance, their team's for team
 * leads, their clients' for account managers.
 */
@Injectable()
export class ReportsUseCase {
  constructor(
    private readonly repository: ReportsRepository,
    private readonly jobs: JobGate,
    private readonly clients: ClientDirectory,
    private readonly people: UserDirectory,
    private readonly masters: MasterRefs,
  ) {}

  async funnel(range: ReportRange): Promise<FunnelReport> {
    const { period, start, end } = periodOf(range);
    const [orgId, jobs] = await Promise.all([this.clients.platformOrgId(), this.scope(range)]);
    const rows = await this.repository.stagesReached(orgId, jobs, start, end);
    const at = new Map(rows.map((r) => [r.key, r.count]));
    // An application keeps its furthest stage when it closes, so "reached" counts every
    // application at that stage or beyond.
    const reached = APPLICATION_STAGES.map((_, i) =>
      APPLICATION_STAGES.slice(i).reduce((sum, s) => sum + (at.get(s) ?? 0), 0),
    );
    return {
      period,
      total: reached[0] ?? 0,
      steps: APPLICATION_STAGES.map((stage, i) => {
        const prev = i > 0 ? (reached[i - 1] ?? 0) : null;
        const count = reached[i] ?? 0;
        return {
          stage,
          label: STAGE_DEFINITIONS[stage].name,
          count,
          dropOffPct: prev ? Math.round((1 - count / prev) * 1000) / 10 : null,
        };
      }),
    };
  }

  async productivity(range: ReportRange): Promise<ProductivityReport> {
    const { period, start, end } = periodOf(range);
    const [orgId, jobs] = await Promise.all([this.clients.platformOrgId(), this.scope(range)]);
    const [calls, added, submitted, owners] = await Promise.all([
      this.repository.callsBy(orgId, jobs, start, end),
      this.repository.addedBy(orgId, jobs, start, end),
      this.repository.submittedBy(orgId, jobs, start, end),
      this.repository.ownersOf(orgId, jobs, start, end),
    ]);
    const tally = new Map<
      string,
      {
        calls: number;
        added: number;
        submitted: number;
        interviews: number;
        offers: number;
        hires: number;
      }
    >();
    const row = (id: string) => {
      let r = tally.get(id);
      if (!r) {
        r = { calls: 0, added: 0, submitted: 0, interviews: 0, offers: 0, hires: 0 };
        tally.set(id, r);
      }
      return r;
    };
    for (const c of calls) if (c.key) row(c.key).calls += c.count;
    for (const a of added) if (a.key) row(a.key).added += a.count;
    for (const s of submitted) if (s.key) row(s.key).submitted += s.count;
    for (const id of owners.interviews) row(id).interviews++;
    for (const id of owners.offers) row(id).offers++;
    for (const id of owners.hires) row(id).hires++;
    const people = await this.people.findMany([...tally.keys()]);
    return {
      period,
      rows: [...tally.entries()]
        .flatMap(([id, counts]) => {
          const p = people.get(id);
          if (p?.userType !== 'internal') return [];
          const recruiter: PersonRef = { id: p.id, fullName: p.fullName, email: p.email };
          return [{ recruiter, ...counts }];
        })
        .sort((a, b) => b.hires - a.hires || b.submitted - a.submitted || b.calls - a.calls),
    };
  }

  async sla(range: ReportRange): Promise<SlaReport> {
    const now = Date.now();
    const [orgId, jobs] = await Promise.all([this.clients.platformOrgId(), this.scope(range)]);
    const [live, pending] = await Promise.all([
      this.repository.liveJobsPublishedBefore(
        orgId,
        jobs,
        new Date(now - SLA_HOURS.firstSubmission * HOUR),
      ),
      this.repository.pendingSubmissions(
        orgId,
        jobs,
        new Date(now - SLA_HOURS.clientDecision * HOUR),
      ),
    ]);
    const counts = await this.repository.submissionCounts(live.map((j) => j.id));
    return {
      noFirstSubmission: live
        .filter((j) => !counts.get(j.id) && j.publishedAt)
        .map((j) => {
          const since = (j.publishedAt as Date).getTime();
          return {
            jobId: j.id,
            title: j.title,
            clientName: j.clientOrg.name,
            liveSince: new Date(since).toISOString(),
            hoursOver: Math.floor((now - since) / HOUR) - SLA_HOURS.firstSubmission,
          };
        })
        .sort((a, b) => b.hoursOver - a.hoursOver),
      clientDecisionsPending: pending.map((s) => ({
        submissionId: s.id,
        applicationId: s.applicationId,
        jobId: s.jobId,
        jobTitle: s.application.job.title,
        clientName: s.application.job.clientOrg.name,
        candidateName: s.application.candidate.fullName,
        submittedAt: s.createdAt.toISOString(),
        hoursWaiting: Math.floor((now - s.createdAt.getTime()) / HOUR),
      })),
    };
  }

  async offers(range: ReportRange): Promise<OfferReport> {
    const { period, start, end } = periodOf(range);
    const [orgId, jobs] = await Promise.all([this.clients.platformOrgId(), this.scope(range)]);
    const [offers, joinings, reasonIds] = await Promise.all([
      this.repository.offersIn(orgId, jobs, start, end),
      this.repository.joiningsIn(orgId, jobs, start, end),
      this.repository.dropReasonIds(orgId, jobs, start, end),
    ]);
    const o = new Map(offers.map((r) => [r.key, r.count]));
    const j = new Map(joinings.map((r) => [r.key, r.count]));
    const made = offers.reduce((sum, r) => sum + r.count, 0);
    // An offer that led to a joining is no longer "made"; it was accepted first.
    const accepted = o.get('accepted') ?? 0;
    const declined = o.get('declined') ?? 0;
    const joined = (j.get('joined') ?? 0) + (j.get('exited') ?? 0);
    const noShows = j.get('no_show') ?? 0;
    const refs = await this.masters.resolve(
      'reason-codes',
      reasonIds.map((r) => r.toString()),
    );
    const reasons = new Map<string, number>();
    for (const id of reasonIds) {
      const name = refs.get(id.toString())?.name ?? 'Other';
      reasons.set(name, (reasons.get(name) ?? 0) + 1);
    }
    return {
      period,
      made,
      accepted,
      declined,
      revoked: o.get('revoked') ?? 0,
      joined,
      noShows,
      acceptancePct: pct(accepted, accepted + declined),
      joiningPct: pct(joined, joined + noShows),
      dropReasons: [...reasons.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  async jobAgeing(range: ReportRange): Promise<JobAgeingReport> {
    const now = Date.now();
    const [orgId, jobs] = await Promise.all([this.clients.platformOrgId(), this.scope(range)]);
    const open = await this.repository.openJobs(orgId, jobs);
    const counts = await this.repository.submissionCounts(open.map((j) => j.id));
    const ages = open.map((j) =>
      Math.floor((now - (j.publishedAt ?? j.createdAt).getTime()) / 86_400_000),
    );
    return {
      open: open.length,
      withoutSubmissions: open.filter((j) => !counts.get(j.id)).length,
      buckets: AGE_BUCKETS.map((b) => ({
        ...b,
        count: ages.filter((d) => d >= b.minDays && (b.maxDays === null || d <= b.maxDays)).length,
      })),
    };
  }

  /** The person's jobs for reports, narrowed to one job when asked. */
  private async scope(range: ReportRange): Promise<JobFilter> {
    const jobs = await this.jobs.idsFor('reports.report.read');
    if (!range.jobId) return jobs;
    if (jobs !== 'all' && !jobs.includes(range.jobId)) {
      throw new AppError(CommonErrorCode.NOT_FOUND, 'Job not found', {
        status: HttpStatus.NOT_FOUND,
      });
    }
    return [range.jobId];
  }
}
