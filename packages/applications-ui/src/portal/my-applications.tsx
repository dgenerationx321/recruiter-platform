'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import { type MyApplication, WORK_MODE_LABEL } from '@recruit/contracts';
import { Alert, Badge, Button, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness, MapPin } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatLakhs } from '@recruit/candidates-ui';
import { CandidateInterviews } from '../interviews/candidate-interviews';
import { MY_APPLICATIONS_KEY } from '../lib/keys';
import { ReasonDialog } from '../lib/reason-dialog';

const TONE: Record<MyApplication['state'], 'brand' | 'accent' | 'neutral'> = {
  active: 'brand',
  action_needed: 'accent',
  closed: 'neutral',
};

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

/** FR-CAN-07: every application with its simple status and timeline. */
export function MyApplications() {
  const api = useApiClient();
  const query = useQuery({
    queryKey: MY_APPLICATIONS_KEY,
    queryFn: () => api.candidate.applications.list(),
  });

  return (
    <div className="grid gap-6">
      <PageHeading
        title="Your applications"
        description="Where each application stands. Recruiters move it along as they review it."
      />
      {query.isPending ? (
        <div className="grid gap-3" aria-busy aria-label="Loading applications">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : query.isError ? (
        <Alert tone="error" title="Your applications could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : query.data.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
          <BriefcaseBusiness className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">No applications yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Find a job that fits and apply with your profile in one step.
          </p>
          <Button asChild>
            <Link href="/jobs">Browse jobs</Link>
          </Button>
        </div>
      ) : (
        <ul className="grid gap-3">
          {query.data.map((a) => (
            <li key={a.id}>
              <ApplicationItem application={a} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ApplicationItem({ application: a }: { application: MyApplication }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [withdrawing, setWithdrawing] = useState(false);
  const place =
    a.job.locations.length > 0
      ? a.job.locations.slice(0, 2).join(', ')
      : WORK_MODE_LABEL[a.job.workMode];

  return (
    <article className="grid gap-4 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="grid min-w-0 gap-1">
          <h2 className="text-[17px] leading-snug font-semibold">
            {a.job.open ? (
              <Link href={`/jobs/${a.job.slug}`} className="hover:text-primary hover:underline">
                {a.job.title}
              </Link>
            ) : (
              a.job.title
            )}
          </h2>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{a.job.company ?? 'Confidential company'}</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden />
              {place}
            </span>
            <span>Applied {day(a.appliedAt)}</span>
          </p>
        </div>
        <Badge tone={TONE[a.state]} className="self-start text-sm">
          {a.label}
        </Badge>
      </div>

      {a.consent?.status === 'pending' ? <ConsentCard application={a} /> : null}

      {a.offer && a.offer.status !== 'declined' ? (
        <section
          aria-label="Your offer"
          className="grid gap-1 rounded-xl border border-success/30 bg-success-soft/60 p-4 text-sm"
        >
          <p className="font-semibold">
            {a.offer.joinedOn ? 'You joined' : 'Offer'}: {formatLakhs(a.offer.offeredCtcPaise)} a
            year
          </p>
          <p className="text-muted-foreground">
            {a.offer.joinedOn
              ? `Joined ${day(a.offer.joinedOn)}. All the best in your new role.`
              : a.offer.expectedJoiningDate
                ? `Expected joining ${day(a.offer.expectedJoiningDate)}. Your recruiter will help with the next steps.`
                : 'Your recruiter will help with the next steps.'}
          </p>
        </section>
      ) : null}

      <CandidateInterviews application={a} />

      <ol className="grid gap-0" aria-label="Progress">
        {a.timeline.map((step, i) => {
          const last = i === a.timeline.length - 1;
          return (
            <li key={`${step.label}-${step.at}`} className="relative flex gap-3 pb-3 last:pb-0">
              {last ? null : (
                <span aria-hidden className="absolute top-3 bottom-0 left-[5px] w-px bg-border" />
              )}
              <span
                aria-hidden
                className={`relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 ${last ? 'border-primary bg-primary' : 'border-border bg-card'}`}
              />
              <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className={last ? 'font-semibold' : 'text-muted-foreground'}>
                  {step.label}
                </span>
                <time dateTime={step.at} className="text-xs text-muted-foreground">
                  {day(step.at)}
                </time>
              </div>
            </li>
          );
        })}
      </ol>

      {a.canWithdraw ? (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/account/messages?application=${a.id}`}>Message recruiter</Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setWithdrawing(true)}>
            Withdraw application
          </Button>
          <ReasonDialog
            open={withdrawing}
            onOpenChange={setWithdrawing}
            title="Withdraw this application?"
            description={`You will no longer be considered for ${a.job.title}. This cannot be undone from here.`}
            category="candidate_drop"
            confirmLabel="Withdraw"
            onConfirm={async (reasonId) => {
              await api.candidate.applications.withdraw(a.id, { reasonId });
              await queryClient.invalidateQueries({ queryKey: MY_APPLICATIONS_KEY });
              toast.success('Application withdrawn');
            }}
          />
        </div>
      ) : null}
    </article>
  );
}

/** FR-CAN-08: the candidate approves or declines sharing with the named employer. */
function ConsentCard({ application: a }: { application: MyApplication }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const consent = a.consent;
  if (!consent) return null;

  async function answer(decision: 'accept' | 'decline') {
    setBusy(decision);
    try {
      await api.candidate.applications.respondConsent(consent?.id ?? '', { decision });
      await queryClient.invalidateQueries({ queryKey: MY_APPLICATIONS_KEY });
      toast.success(
        decision === 'accept'
          ? 'Thanks, your profile will be shared'
          : 'Your profile will not be shared',
      );
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby={`consent-${consent.id}`}
      className="grid gap-3 rounded-xl border border-accent/40 bg-warning-soft/50 p-4"
    >
      <h3 id={`consent-${consent.id}`} className="font-semibold">
        Can we share your profile with {consent.company}?
      </h3>
      <p className="text-sm leading-relaxed">{consent.notice}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          loading={busy === 'accept'}
          disabled={busy !== null}
          onClick={() => void answer('accept')}
        >
          Yes, share my profile
        </Button>
        <Button
          size="sm"
          variant="outline"
          loading={busy === 'decline'}
          disabled={busy !== null}
          onClick={() => void answer('decline')}
        >
          No, don&apos;t share
        </Button>
      </div>
    </section>
  );
}
