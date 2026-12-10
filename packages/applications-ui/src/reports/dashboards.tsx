'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { Alert, Badge, Skeleton } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarClock,
  CalendarHeart,
  ClipboardCheck,
  ListTodo,
  Send,
  TriangleAlert,
} from 'lucide-react';
import Link from 'next/link';
import { BarList, Panel, StatTile } from './charts';

/** FR-REC-01: the recruiter's home: today's work and their jobs at a glance. */
export function InternalDashboardView() {
  const api = useApiClient();
  const query = useQuery({
    queryKey: ['dashboard', 'internal'],
    queryFn: () => api.internal.dashboard(),
  });
  if (query.isPending)
    return <Skeleton className="h-48" aria-busy aria-label="Loading your dashboard" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="Your dashboard could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const d = query.data;
  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Link href="/tasks" className="rounded-2xl">
          <StatTile
            icon={<ListTodo />}
            label="Tasks today"
            value={d.tasks.dueToday}
            hint={d.tasks.overdue > 0 ? `${d.tasks.overdue} overdue` : 'None overdue'}
            tone={d.tasks.overdue > 0 ? 'alert' : 'default'}
          />
        </Link>
        <Link href="/follow-ups" className="rounded-2xl">
          <StatTile icon={<CalendarHeart />} label="Check-ins due" value={d.followUpsDue} />
        </Link>
        <StatTile icon={<Send />} label="Submitted this week" value={d.submittedThisWeek} />
        <StatTile
          icon={<CalendarClock />}
          label="Interviews, next 7 days"
          value={d.interviewsThisWeek}
        />
        {d.qcWaiting !== null ? (
          <Link href="/qc" className="rounded-2xl">
            <StatTile icon={<ClipboardCheck />} label="Waiting for QC" value={d.qcWaiting} />
          </Link>
        ) : null}
      </div>
      {d.myJobs.length > 0 ? (
        <Panel
          title="My open jobs"
          description="Active candidates and submissions per job. A flag means nothing was submitted within 48 hours of going live."
        >
          <ul className="grid gap-2">
            {d.myJobs.map((j) => (
              <li key={j.id}>
                <Link
                  href={`/jobs/${j.id}/pipeline`}
                  className="grid gap-1 rounded-xl border p-3 text-sm transition-colors hover:bg-subtle sm:grid-cols-[1fr_auto] sm:items-center"
                >
                  <span className="grid min-w-0">
                    <span className="truncate font-medium">{j.title}</span>
                    <span className="truncate text-muted-foreground">{j.clientName}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums text-muted-foreground">
                      {j.active} active · {j.submitted} submitted
                    </span>
                    {j.slaBreached ? (
                      <Badge tone="danger">
                        <TriangleAlert className="size-3" aria-hidden /> SLA
                      </Badge>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}

/** FR-CLI-12: the client's home. */
export function ClientDashboardView() {
  const api = useApiClient();
  const query = useQuery({
    queryKey: ['dashboard', 'client'],
    queryFn: () => api.client.dashboard(),
  });
  if (query.isPending)
    return <Skeleton className="h-48" aria-busy aria-label="Loading your dashboard" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="Your dashboard could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const d = query.data;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,26rem)]">
      <div className="grid grid-cols-2 content-start gap-3">
        <StatTile label="Open jobs" value={d.openJobs} />
        <StatTile
          label="Profiles awaiting review"
          value={d.awaitingReview}
          hint="Decide within 48 hours to keep candidates warm."
          tone={d.awaitingReview > 0 ? 'alert' : 'default'}
        />
        <Link href="/interviews" className="rounded-2xl">
          <StatTile label="Interviews, next 7 days" value={d.interviewsThisWeek} />
        </Link>
        <StatTile label="Hires to date" value={d.hires} />
      </div>
      <Panel title="Your hiring funnel" description="All profiles we have sent you.">
        <BarList
          label="Candidates at each step"
          valueLabel="Candidates"
          data={d.funnel.map((s) => ({ label: s.label, value: s.count }))}
          empty="No profiles sent yet."
        />
      </Panel>
    </div>
  );
}
