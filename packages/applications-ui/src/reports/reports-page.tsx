'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import { addDays, istToday, type ReportRange } from '@recruit/contracts';
import { Alert, Badge, cn, Input, Skeleton } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock3 } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { BarList, Panel, StatTile } from './charts';

const PRESETS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
] as const;

function Loading<T>({
  query,
  children,
  height = 'h-40',
}: {
  query: { isPending: boolean; isError: boolean; error: unknown; data: T | undefined };
  children: (data: T) => ReactNode;
  height?: string;
}) {
  if (query.isPending) return <Skeleton className={height} />;
  if (query.isError || query.data === undefined) {
    return (
      <Alert tone="error" title="Not loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  return <>{children(query.data)}</>;
}

/** FR-REC-19: the team lead's (and account manager's) reports for their jobs. */
export function ReportsPage() {
  const api = useApiClient();
  const canSeeExecutive = useCan('reports.executive.read', 'all');
  const today = istToday();
  const [range, setRange] = useState<ReportRange>({ from: addDays(today, -29), to: today });
  const key = [range.from, range.to] as const;
  const funnel = useQuery({
    queryKey: ['reports', 'funnel', ...key],
    queryFn: () => api.internal.reports.funnel(range),
  });
  const people = useQuery({
    queryKey: ['reports', 'productivity', ...key],
    queryFn: () => api.internal.reports.productivity(range),
  });
  const offers = useQuery({
    queryKey: ['reports', 'offers', ...key],
    queryFn: () => api.internal.reports.offers(range),
  });
  const sla = useQuery({ queryKey: ['reports', 'sla'], queryFn: () => api.internal.reports.sla() });
  const ageing = useQuery({
    queryKey: ['reports', 'ageing'],
    queryFn: () => api.internal.reports.jobAgeing(),
  });

  return (
    <div className="grid gap-6">
      {canSeeExecutive ? (
        <Link
          href="/reports/executive"
          className="flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-sm hover:bg-muted/50"
        >
          <span>
            <span className="font-medium">Business overview</span>
            <span className="block text-muted-foreground">
              Revenue, forecast, hires, clients and AI cost across the business.
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        </Link>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading
          title="Reports"
          description="Your team's jobs: how candidates move, who is doing what, and what needs attention."
        />
        <div className="flex flex-wrap items-end gap-2" role="group" aria-label="Period">
          {PRESETS.map((p) => {
            const active = range.to === today && range.from === addDays(today, -(p.days - 1));
            return (
              <button
                key={p.days}
                type="button"
                aria-pressed={active}
                onClick={() => setRange({ from: addDays(today, -(p.days - 1)), to: today })}
                className={cn(
                  'h-9 rounded-md border px-3 text-sm font-medium transition-colors hover:bg-subtle',
                  active && 'border-primary/50 bg-primary-soft text-primary-soft-foreground',
                )}
              >
                {p.label}
              </button>
            );
          })}
          <label className="grid gap-0.5 text-xs text-muted-foreground">
            From
            <Input
              type="date"
              className="h-9 w-40"
              value={range.from ?? ''}
              max={range.to}
              onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))}
            />
          </label>
          <label className="grid gap-0.5 text-xs text-muted-foreground">
            To
            <Input
              type="date"
              className="h-9 w-40"
              value={range.to ?? ''}
              min={range.from}
              max={today}
              onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))}
            />
          </label>
        </div>
      </div>

      <Loading query={offers} height="h-24">
        {(o) => (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Offers made" value={o.made} />
            <StatTile
              label="Offer acceptance"
              value={o.acceptancePct === null ? null : `${o.acceptancePct}%`}
              hint={`${o.accepted} accepted, ${o.declined} declined`}
            />
            <StatTile label="Joined" value={o.joined} />
            <StatTile
              label="Joining rate"
              value={o.joiningPct === null ? null : `${o.joiningPct}%`}
              hint={`${o.noShows} did not join`}
              tone={o.noShows > 0 ? 'alert' : 'default'}
            />
          </div>
        )}
      </Loading>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Recruitment funnel"
          description="Applications in the period, by the furthest stage they reached."
        >
          <Loading query={funnel}>
            {(f) => (
              <BarList
                label="Applications reaching each stage"
                valueLabel="Applications"
                data={f.steps.map((s) => ({
                  label: s.label,
                  value: s.count,
                  note:
                    s.dropOffPct === null
                      ? null
                      : `${s.dropOffPct}% dropped off from the step before`,
                }))}
                empty="No applications in this period."
              />
            )}
          </Loading>
        </Panel>

        <Panel
          title="SLA breaches"
          description="Live now: first submission due within 48 hours, client feedback within 48 hours."
        >
          <Loading query={sla}>
            {(s) =>
              s.noFirstSubmission.length === 0 && s.clientDecisionsPending.length === 0 ? (
                <p className="text-sm text-muted-foreground">Everything is within SLA.</p>
              ) : (
                <ul className="grid gap-2 text-sm">
                  {s.noFirstSubmission.map((j) => (
                    <li
                      key={j.jobId}
                      className="flex items-start justify-between gap-3 rounded-lg border p-3"
                    >
                      <span className="grid min-w-0">
                        <Link
                          href={`/jobs/${j.jobId}/pipeline`}
                          className="truncate font-medium hover:underline"
                        >
                          {j.title}
                        </Link>
                        <span className="text-muted-foreground">
                          {j.clientName} · no submission yet
                        </span>
                      </span>
                      <Badge tone="danger">
                        <Clock3 className="size-3" aria-hidden /> {j.hoursOver} h over
                      </Badge>
                    </li>
                  ))}
                  {s.clientDecisionsPending.map((p) => (
                    <li
                      key={p.submissionId}
                      className="flex items-start justify-between gap-3 rounded-lg border p-3"
                    >
                      <span className="grid min-w-0">
                        <Link
                          href={`/jobs/${p.jobId}/pipeline?open=${p.applicationId}`}
                          className="truncate font-medium hover:underline"
                        >
                          {p.candidateName ?? 'Candidate'} · {p.jobTitle}
                        </Link>
                        <span className="text-muted-foreground">
                          Waiting on {p.clientName} since {relativeTime(p.submittedAt)}
                        </span>
                      </span>
                      <Badge tone="accent">{p.hoursWaiting} h</Badge>
                    </li>
                  ))}
                </ul>
              )
            }
          </Loading>
        </Panel>
      </div>

      <Panel title="Recruiter productivity" description="What each recruiter did in the period.">
        <Loading query={people}>
          {(p) =>
            p.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity in this period.</p>
            ) : (
              <div className="-mx-5 overflow-x-auto px-5">
                <table className="w-full min-w-[36rem] text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-2 font-medium">Recruiter</th>
                      {['Calls', 'Added', 'Submitted', 'Interviews', 'Offers', 'Hires'].map((h) => (
                        <th key={h} className="py-2 text-right font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {p.rows.map((r) => {
                      const top = Math.max(1, ...p.rows.map((x) => x.submitted));
                      return (
                        <tr key={r.recruiter.id} className="border-t">
                          <td className="py-2 font-medium">
                            {r.recruiter.fullName ?? r.recruiter.email}
                          </td>
                          <td className="py-2 text-right tabular-nums">{r.calls}</td>
                          <td className="py-2 text-right tabular-nums">{r.added}</td>
                          <td className="py-2">
                            <span className="flex items-center justify-end gap-2">
                              <span
                                aria-hidden
                                className="h-2 rounded-r-[4px] bg-primary"
                                style={{ width: `${(r.submitted / top) * 3}rem` }}
                              />
                              <span className="tabular-nums">{r.submitted}</span>
                            </span>
                          </td>
                          <td className="py-2 text-right tabular-nums">{r.interviews}</td>
                          <td className="py-2 text-right tabular-nums">{r.offers}</td>
                          <td className="py-2 text-right font-semibold tabular-nums">{r.hires}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          }
        </Loading>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Open jobs by age" description="Since they went live.">
          <Loading query={ageing}>
            {(a) => (
              <div className="grid gap-3">
                <BarList
                  label="Open jobs by age"
                  valueLabel="Jobs"
                  data={a.buckets.map((b) => ({ label: b.label, value: b.count }))}
                  empty="No open jobs."
                />
                <p className="text-sm text-muted-foreground">
                  {a.open} open ·{' '}
                  <span
                    className={a.withoutSubmissions > 0 ? 'font-semibold text-destructive' : ''}
                  >
                    {a.withoutSubmissions} without a submission
                  </span>
                </p>
              </div>
            )}
          </Loading>
        </Panel>
        <Panel
          title="Why candidates dropped"
          description="Declined offers and no-shows in the period."
        >
          <Loading query={offers}>
            {(o) => (
              <BarList
                label="Drop-out reasons"
                valueLabel="Candidates"
                data={o.dropReasons.map((r) => ({ label: r.reason, value: r.count }))}
                empty="No declines or no-shows in this period."
              />
            )}
          </Loading>
        </Panel>
      </div>
    </div>
  );
}
