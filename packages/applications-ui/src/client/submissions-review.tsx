'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import { formatExpMonths, formatLakhs, formatNotice } from '@recruit/candidates-ui';
import {
  type BulkClientDecision,
  bulkDecisionTargets,
  CLIENT_SUBMISSION_STATUS_LABEL,
  COMPARE_MAX,
  CLIENT_DECISION_RESULT,
  type ClientDecision,
  type ClientSubmissionDetail,
  type ClientSubmissionItem,
  type ClientSubmissionStatus,
  SCORE_BUCKET_LABEL,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  cn,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  Field,
  FieldLabel,
  Skeleton,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Columns3, Mail, Phone, UsersRound, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { InterviewRounds } from '../interviews/interview-rounds';
import { CommentsThread } from '../collaboration/comments-thread';
import { OfferSection } from '../offers/offer-section';
import { ReasonDialog } from '../lib/reason-dialog';
import { SubmissionCompare } from './submission-compare';

const TABS: { key: 'open' | ClientSubmissionStatus; label: string }[] = [
  { key: 'open', label: 'To review' },
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'on_hold', label: 'On hold' },
  { key: 'rejected', label: 'Rejected' },
];

const STATUS_TONE: Record<
  ClientSubmissionStatus,
  'brand' | 'success' | 'accent' | 'neutral' | 'danger'
> = {
  pending: 'brand',
  info_requested: 'accent',
  shortlisted: 'success',
  on_hold: 'accent',
  rejected: 'neutral',
};

const listKey = (jobId: string) => ['client-submissions', jobId] as const;

/**
 * FR-CLI-06/07: the profiles we sent for one job. Contact details stay hidden until the client
 * shortlists; every decision is recorded, and rejections carry a reason.
 */
export function SubmissionsReview({ jobId, jobPath }: { jobId: string; jobPath: string }) {
  const api = useApiClient();
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('open');
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [comparing, setComparing] = useState(false);
  const canDecide = useCan('submissions.submission.decide');
  const query = useQuery({
    queryKey: listKey(jobId),
    queryFn: () => api.client.submissions.list(jobId),
  });
  // Keep the list order, and drop picks that no longer exist after a refetch.
  const pickedItems = (query.data ?? []).filter((s) => picked.has(s.id));

  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const inTab = (s: ClientSubmissionItem) =>
    tab === 'open' ? s.status === 'pending' || s.status === 'info_requested' : s.status === tab;

  return (
    <div className="grid gap-5">
      <Link
        href={jobPath}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Job details
      </Link>
      <header className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Candidates for you</h1>
        <p className="text-[15px] text-muted-foreground">
          Screened by our team and approved by each candidate for sharing with you.
        </p>
      </header>

      {query.isPending ? (
        <Skeleton className="h-64" aria-busy aria-label="Loading candidates" />
      ) : query.isError ? (
        <Alert tone="error" title="The candidates could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : (
        <>
          <nav aria-label="Status" className="-mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
            <ul className="flex gap-1">
              {TABS.map((t) => {
                const count = query.data.filter((s) =>
                  t.key === 'open'
                    ? s.status === 'pending' || s.status === 'info_requested'
                    : s.status === t.key,
                ).length;
                return (
                  <li key={t.key}>
                    <button
                      type="button"
                      aria-current={tab === t.key ? 'page' : undefined}
                      onClick={() => setTab(t.key)}
                      className={cn(
                        '-mb-px inline-flex h-11 cursor-pointer items-center gap-1.5 border-b-2 px-3 text-sm font-semibold whitespace-nowrap',
                        tab === t.key
                          ? 'border-primary text-foreground'
                          : 'border-transparent text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {t.label}
                      <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
                        {count}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          {query.data.filter(inTab).length === 0 ? (
            <div className="grid justify-items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-14 text-center">
              <UsersRound className="size-6 text-muted-foreground" aria-hidden />
              <p className="font-semibold">Nothing here yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                We send profiles as soon as they pass our checks. You will get an email for each
                one.
              </p>
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {query.data.filter(inTab).map((s) => (
                <li key={s.id}>
                  <SubmissionCard
                    item={s}
                    onOpen={() => setOpen(s.id)}
                    picked={picked.has(s.id)}
                    onPick={(on) => toggle(s.id, on)}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {pickedItems.length > 0 ? (
        <BulkBar
          jobId={jobId}
          items={pickedItems}
          canDecide={canDecide}
          onCompare={() => setComparing(true)}
          onClear={() => setPicked(new Set())}
        />
      ) : null}
      <SubmissionCompare
        items={pickedItems.slice(0, COMPARE_MAX)}
        open={comparing && pickedItems.length >= 2}
        onOpenChange={setComparing}
        onOpenProfile={(id) => {
          setComparing(false);
          setOpen(id);
        }}
      />
      <SubmissionDialog id={open} jobId={jobId} onClose={() => setOpen(null)} />
    </div>
  );
}

function facts(s: ClientSubmissionItem): string {
  return [
    s.candidate.totalExpMonths !== null ? formatExpMonths(s.candidate.totalExpMonths) : null,
    s.candidate.location,
    s.currentCtcPaise !== null ? `CTC ${formatLakhs(s.currentCtcPaise)}` : null,
    s.expectedCtcPaise !== null ? `expects ${formatLakhs(s.expectedCtcPaise)}` : null,
    s.noticeDays !== null ? `${formatNotice(s.noticeDays)} notice` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const BULK_LABEL: Record<BulkClientDecision, string> = {
  shortlist: 'Shortlist',
  hold: 'Hold',
  reject: 'Reject',
};

/**
 * FR-CLI-08: what to do with the picked profiles. Each decision goes through the same API call as
 * a single one, so permissions, the status rules and the audit trail are unchanged; profiles the
 * decision does not apply to are skipped and the count says so.
 */
function BulkBar({
  jobId,
  items,
  canDecide,
  onCompare,
  onClear,
}: {
  jobId: string;
  items: ClientSubmissionItem[];
  canDecide: boolean;
  onCompare: () => void;
  onClear: () => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<BulkClientDecision | null>(null);
  const [rejecting, setRejecting] = useState(false);

  async function apply(decision: BulkClientDecision, reasonId?: string) {
    const targets = bulkDecisionTargets(items, decision);
    if (targets.length === 0) {
      toast.error(`None of the picked candidates can be marked that way`);
      return;
    }
    setBusy(decision);
    let done = 0;
    let failed = 0;
    for (const s of targets) {
      try {
        await api.client.submissions.decide(s.id, {
          decision,
          feedback: null,
          version: s.version,
          ...(reasonId ? { reasonId } : {}),
        });
        done += 1;
      } catch {
        failed += 1;
      }
    }
    setBusy(null);
    void queryClient.invalidateQueries({ queryKey: listKey(jobId) });
    const skipped = items.length - targets.length;
    const label = CLIENT_SUBMISSION_STATUS_LABEL[CLIENT_DECISION_RESULT[decision]].toLowerCase();
    const parts = [`${done} marked ${label}`];
    if (skipped > 0) parts.push(`${skipped} skipped`);
    if (failed > 0) parts.push(`${failed} could not be changed, try again`);
    (failed > 0 ? toast.error : toast.success)(parts.join(', '));
    if (failed === 0) onClear();
  }

  const tooMany = items.length > COMPARE_MAX;
  return (
    <div
      role="region"
      aria-label="Picked candidates"
      className="sticky bottom-4 z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-lg"
    >
      <p className="mr-auto px-1 text-sm font-semibold tabular-nums">{items.length} picked</p>
      <Button
        variant="outline"
        size="sm"
        disabled={items.length < 2 || tooMany}
        title={tooMany ? `Compare up to ${COMPARE_MAX} at a time` : undefined}
        onClick={onCompare}
      >
        <Columns3 aria-hidden /> Compare
      </Button>
      {canDecide ? (
        <>
          <Button
            size="sm"
            loading={busy === 'shortlist'}
            disabled={busy !== null}
            onClick={() => void apply('shortlist')}
          >
            {BULK_LABEL.shortlist}
          </Button>
          <Button
            variant="outline"
            size="sm"
            loading={busy === 'hold'}
            disabled={busy !== null}
            onClick={() => void apply('hold')}
          >
            {BULK_LABEL.hold}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            loading={busy === 'reject'}
            disabled={busy !== null}
            onClick={() => setRejecting(true)}
          >
            {BULK_LABEL.reject}
          </Button>
        </>
      ) : null}
      <Button variant="ghost" size="sm" onClick={onClear} disabled={busy !== null}>
        <X aria-hidden /> Clear
      </Button>
      <ReasonDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title={`Reject ${items.length === 1 ? 'this candidate' : `${items.length} candidates`}?`}
        description="One reason for all of them, so we can send better matches."
        category="client_rejection"
        confirmLabel="Reject"
        onConfirm={(reasonId) => apply('reject', reasonId)}
      />
    </div>
  );
}

function SubmissionCard({
  item: s,
  onOpen,
  picked,
  onPick,
}: {
  item: ClientSubmissionItem;
  onOpen: () => void;
  picked: boolean;
  onPick: (on: boolean) => void;
}) {
  const name = s.candidate.fullName ?? 'Candidate';
  return (
    <article
      className={cn(
        'relative grid gap-3 rounded-xl border bg-card p-5 hover:border-primary/40 has-focus-visible:outline-2 has-focus-visible:outline-ring',
        picked && 'border-primary',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <Checkbox
          checked={picked}
          onCheckedChange={(v) => onPick(v === true)}
          aria-label={`Pick ${name}`}
          className="relative z-10 mt-1"
        />
        <div className="mr-auto grid min-w-0 gap-0.5">
          <h2 className="text-[17px] font-semibold">
            <button
              type="button"
              onClick={onOpen}
              className="text-left outline-none after:absolute after:inset-0"
            >
              {name}
            </button>
          </h2>
          <p className="truncate text-sm text-muted-foreground">
            {s.candidate.headline ??
              [s.candidate.currentTitle, s.candidate.currentCompany].filter(Boolean).join(' at ')}
          </p>
        </div>
        <Badge tone={STATUS_TONE[s.status]}>{CLIENT_SUBMISSION_STATUS_LABEL[s.status]}</Badge>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">{facts(s)}</p>
      <p className="line-clamp-3 text-sm leading-relaxed">{s.summary}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {s.aiFit ? <Badge tone="success">{SCORE_BUCKET_LABEL[s.aiFit.bucket]}</Badge> : null}
        {s.candidate.skills.slice(0, 4).map((k) => (
          <span key={k} className="rounded bg-subtle px-1.5 py-0.5 text-xs font-medium">
            {k}
          </span>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">
          Sent {relativeTime(s.submittedAt)}
        </span>
      </div>
    </article>
  );
}

function SubmissionDialog({
  id,
  jobId,
  onClose,
}: {
  id: string | null;
  jobId: string;
  onClose: () => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['client-submission', id],
    queryFn: () => api.client.submissions.get(id ?? ''),
    enabled: id !== null,
  });
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState<ClientDecision | null>(null);
  const [rejecting, setRejecting] = useState(false);

  async function decide(decision: ClientDecision, extra: { reasonId?: string } = {}) {
    if (!query.data) return;
    if (decision === 'request_info' && feedback.trim().length < 5) {
      toast.error('Say what you would like to know in the note');
      return;
    }
    setBusy(decision);
    try {
      const saved = await api.client.submissions.decide(query.data.id, {
        decision,
        feedback: feedback.trim() || null,
        version: query.data.version,
        ...extra,
      });
      queryClient.setQueryData(['client-submission', id], saved);
      void queryClient.invalidateQueries({ queryKey: listKey(jobId) });
      setFeedback('');
      toast.success(`Marked ${CLIENT_SUBMISSION_STATUS_LABEL[saved.status].toLowerCase()}`);
    } catch (e) {
      toast.error(describeError(e));
      void query.refetch();
    } finally {
      setBusy(null);
    }
  }

  const save = (saved: ClientSubmissionDetail) => {
    queryClient.setQueryData(['client-submission', id], saved);
    void queryClient.invalidateQueries({ queryKey: listKey(jobId) });
    void queryClient.invalidateQueries({ queryKey: ['client-interviews'] });
  };

  const d = query.data;
  const can = (x: ClientDecision) => d?.can.decide.includes(x) ?? false;
  return (
    <Dialog open={id !== null} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader
          title={d?.candidate.fullName ?? 'Candidate'}
          description={d ? facts(d) : 'Loading'}
        />
        <DialogBody className="grid gap-5">
          {query.isPending ? (
            <Skeleton className="h-48" aria-busy aria-label="Loading candidate" />
          ) : query.isError ? (
            <Alert tone="error" title="This profile could not be loaded">
              {describeError(query.error)}
            </Alert>
          ) : d ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={STATUS_TONE[d.status]}>
                  {CLIENT_SUBMISSION_STATUS_LABEL[d.status]}
                </Badge>
                {d.aiFit ? (
                  <Badge tone="success">{SCORE_BUCKET_LABEL[d.aiFit.bucket]}</Badge>
                ) : null}
              </div>
              {d.contact ? (
                <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl border bg-subtle px-4 py-3 text-sm">
                  {d.contact.email ? (
                    <a
                      href={`mailto:${d.contact.email}`}
                      className="inline-flex items-center gap-1.5 font-medium hover:underline"
                    >
                      <Mail className="size-4" aria-hidden /> {d.contact.email}
                    </a>
                  ) : null}
                  {d.contact.phone ? (
                    <a
                      href={`tel:${d.contact.phone}`}
                      className="inline-flex items-center gap-1.5 font-medium hover:underline"
                    >
                      <Phone className="size-4" aria-hidden /> {d.contact.phone}
                    </a>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Contact details appear once you shortlist.
                </p>
              )}
              <section className="grid gap-2">
                <h3 className="text-sm font-semibold">Why we think they fit</h3>
                <p className="text-sm leading-relaxed whitespace-pre-line">{d.summary}</p>
                <ul className="list-disc pl-5 text-sm">
                  {d.keyPoints.map((k) => (
                    <li key={k}>{k}</li>
                  ))}
                </ul>
                {d.aiFit?.summary ? (
                  <p className="text-sm text-muted-foreground">AI review: {d.aiFit.summary}</p>
                ) : null}
              </section>
              {d.experiences.length > 0 ? (
                <section className="grid gap-2">
                  <h3 className="text-sm font-semibold">Work history</h3>
                  <ul className="grid gap-1 text-sm">
                    {d.experiences.map((e, i) => (
                      <li key={i}>
                        <span className="font-medium">{e.title}</span>, {e.company}
                        <span className="text-muted-foreground">
                          {' '}
                          ({e.startMonth ?? '?'} – {e.isCurrent ? 'present' : (e.endMonth ?? '?')})
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {d.educations.length > 0 ? (
                <section className="grid gap-1 text-sm">
                  <h3 className="font-semibold">Education</h3>
                  {d.educations.map((e, i) => (
                    <p key={i}>
                      {e.degree}
                      {e.institution ? `, ${e.institution}` : ''}
                      {e.endYear ? ` (${e.endYear})` : ''}
                    </p>
                  ))}
                </section>
              ) : null}
              {d.feedback ? <p className="text-sm">Your note: “{d.feedback}”</p> : null}

              {d.can.decide.length > 0 ? (
                <section className="grid gap-3 rounded-xl border bg-subtle p-4">
                  <Field>
                    <FieldLabel htmlFor="client-feedback">Note for our team (optional)</FieldLabel>
                    <Textarea
                      id="client-feedback"
                      rows={2}
                      maxLength={2000}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    {can('shortlist') ? (
                      <Button
                        loading={busy === 'shortlist'}
                        disabled={busy !== null}
                        onClick={() => void decide('shortlist')}
                      >
                        Shortlist
                      </Button>
                    ) : null}
                    {can('hold') ? (
                      <Button
                        variant="outline"
                        loading={busy === 'hold'}
                        disabled={busy !== null}
                        onClick={() => void decide('hold')}
                      >
                        Hold
                      </Button>
                    ) : null}
                    {can('request_info') ? (
                      <Button
                        variant="outline"
                        loading={busy === 'request_info'}
                        disabled={busy !== null}
                        onClick={() => void decide('request_info')}
                      >
                        Ask for more info
                      </Button>
                    ) : null}
                    {can('reject') ? (
                      <Button
                        variant="outline"
                        className="text-destructive"
                        disabled={busy !== null}
                        onClick={() => setRejecting(true)}
                      >
                        Reject
                      </Button>
                    ) : null}
                  </div>
                </section>
              ) : null}
              {d.status === 'shortlisted' || d.interviews.length > 0 ? (
                <InterviewRounds
                  interviews={d.interviews}
                  canSchedule={d.can.scheduleInterview}
                  emptyHint="Schedule the first round, or offer a few times for the candidate to pick."
                  feedbackHref={(interviewId) => `/interviews/${interviewId}`}
                  actions={{
                    schedule: async (body) =>
                      save(await api.client.submissions.scheduleInterview(d.id, body)),
                    interviewers: () => api.client.interviews.interviewers(),
                    reschedule: async (iid, body) =>
                      save(await api.client.interviews.reschedule(iid, body)),
                    cancel: async (iid, body) =>
                      save(await api.client.interviews.cancel(iid, body)),
                    outcome: async (iid, body) =>
                      save(await api.client.interviews.outcome(iid, body)),
                    pickSlot: async (iid, body) =>
                      save(await api.client.interviews.pickSlot(iid, body)),
                  }}
                />
              ) : null}
              <OfferSection
                offer={d.offer}
                joining={d.joining}
                canMakeOffer={d.can.makeOffer}
                actions={{
                  make: async (body) => save(await api.client.submissions.makeOffer(d.id, body)),
                  update: async (offerId, body) =>
                    save(await api.client.submissions.updateOffer(offerId, body)),
                  recordJoining: async (body) =>
                    save(await api.client.submissions.recordJoining(d.id, body)),
                }}
              />
              <CommentsThread
                side="client"
                subject={{ type: 'application', id: d.applicationId }}
                title="Questions for our team"
              />
              <ReasonDialog
                open={rejecting}
                onOpenChange={setRejecting}
                title="Reject this candidate?"
                description="Tell us why, so we can send better matches."
                category="client_rejection"
                confirmLabel="Reject"
                onConfirm={(reasonId) => decide('reject', { reasonId })}
              />
            </>
          ) : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
