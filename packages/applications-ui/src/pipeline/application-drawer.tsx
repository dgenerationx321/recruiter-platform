'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, formatIstDateTime, relativeTime } from '@recruit/auth-ui';
import { formatExpMonths, formatLakhs, formatNotice } from '@recruit/candidates-ui';
import {
  APPLICATION_SOURCE_LABEL,
  APPLICATION_STATUS_LABEL,
  type ApplicationDetail,
  type ApplicationHistoryItem,
  type MoveApplicationInput,
  STAGE_DEFINITIONS,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  Select,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleX, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { applicationKey, PIPELINE_KEY } from '../lib/keys';
import { ReasonDialog } from '../lib/reason-dialog';
import { ScreeningSection } from './screening-section';
import { PreScreenSection } from './prescreen-section';
import { VoiceInterviewSection } from './voice-interview-section';
import { CommentsThread } from '../collaboration/comments-thread';
import { TasksSection } from '../collaboration/tasks-section';
import { ConversationSection } from '../communications/conversation-section';
import { MessagesSection } from '../communications/messages-section';
import { InterviewsSection } from './interviews-section';
import { OfferPanel } from './offer-panel';
import { SubmissionSection } from './submission-section';
import { WorkflowSection } from './workflow-section';

/** One application: who, where it is, what they answered, what happened, and what can happen next. */
export function ApplicationDrawer({
  applicationId,
  onClose,
  candidatesPath,
}: {
  applicationId: string | null;
  onClose: () => void;
  candidatesPath: string;
}) {
  const api = useApiClient();
  const query = useQuery({
    queryKey: applicationKey(applicationId ?? ''),
    queryFn: () => api.internal.applications.get(applicationId ?? ''),
    enabled: applicationId !== null,
  });
  const name = query.data?.candidate.fullName ?? 'Application';

  return (
    <Dialog open={applicationId !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader
          title={name}
          description={
            query.data
              ? `${query.data.job.title} · ${query.data.job.clientName}`
              : 'Loading the application'
          }
        />
        <DialogBody className="grid gap-6">
          {query.isPending ? (
            <div className="grid gap-3" aria-busy aria-label="Loading application">
              <Skeleton className="h-16" />
              <Skeleton className="h-40" />
            </div>
          ) : query.isError ? (
            <Alert tone="error" title="This application could not be loaded">
              {describeError(query.error)}
            </Alert>
          ) : (
            <Detail detail={query.data} candidatesPath={candidatesPath} />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function Detail({
  detail: d,
  candidatesPath,
}: {
  detail: ApplicationDetail;
  candidatesPath: string;
}) {
  const c = d.candidate;
  const facts = [
    c.totalExpMonths !== null ? formatExpMonths(c.totalExpMonths) : null,
    c.location,
    c.noticeDays !== null ? `${formatNotice(c.noticeDays)} notice` : null,
    c.expectedCtcPaise !== null ? `Expects ${formatLakhs(c.expectedCtcPaise)}` : null,
  ].filter(Boolean);

  return (
    <>
      <section className="grid gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="brand">{STAGE_DEFINITIONS[d.stage].name}</Badge>
          {d.status !== 'active' ? (
            <Badge tone={d.status === 'rejected' || d.status === 'withdrawn' ? 'danger' : 'accent'}>
              {APPLICATION_STATUS_LABEL[d.status]}
            </Badge>
          ) : null}
          <Badge>{APPLICATION_SOURCE_LABEL[d.source]}</Badge>
        </div>
        {c.headline || c.currentTitle ? (
          <p className="text-[15px]">
            {c.headline ?? [c.currentTitle, c.currentCompany].filter(Boolean).join(' at ')}
          </p>
        ) : null}
        {facts.length > 0 ? (
          <p className="text-sm text-muted-foreground">{facts.join(' · ')}</p>
        ) : null}
        <Link
          href={`${candidatesPath}/${c.id}`}
          className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-primary underline-offset-2 hover:underline"
        >
          Open full profile <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </section>

      <Actions detail={d} />

      <WorkflowSection detail={d} />

      <SubmissionSection detail={d} />

      <InterviewsSection detail={d} />

      <OfferPanel detail={d} />

      <TasksSection
        subject={{ type: 'application', id: d.id }}
        label={`${d.candidate.fullName ?? 'the candidate'} · ${d.job.title}`}
      />

      <CommentsThread
        side="team"
        subject={{ type: 'application', id: d.id }}
        title="Notes and comments"
      />

      <ConversationSection applicationId={d.id} />

      <MessagesSection applicationId={d.id} jobId={d.jobId} />

      <ScreeningSection applicationId={d.id} />

      <PreScreenSection detail={d} />
      <VoiceInterviewSection detail={d} />

      {d.answers.length > 0 ? (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Screening answers</h3>
          <ul className="grid gap-2">
            {d.answers.map((a) => (
              <li key={a.questionId} className="grid gap-0.5 rounded-lg border p-3 text-sm">
                <p className="text-muted-foreground">{a.prompt}</p>
                <p className="flex items-center gap-1.5 font-medium">
                  {a.passed === true ? (
                    <CircleCheck
                      className="size-4 text-success"
                      aria-label="Meets the requirement"
                    />
                  ) : a.passed === false ? (
                    <CircleX
                      className="size-4 text-destructive"
                      aria-label="Misses the requirement"
                    />
                  ) : null}
                  {a.answer === 'yes' ? 'Yes' : a.answer === 'no' ? 'No' : a.answer}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="grid gap-2">
        <h3 className="text-sm font-semibold">History</h3>
        <ol className="grid gap-3 border-l pl-4">
          {[...d.history].reverse().map((h) => (
            <li key={h.id} className="grid gap-0.5 text-sm">
              <p className="font-medium">{historyLine(h)}</p>
              {h.reason ? <p className="text-muted-foreground">Reason: {h.reason.name}</p> : null}
              {h.note ? (
                <p className="whitespace-pre-line text-muted-foreground">“{h.note}”</p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {h.actor?.fullName ?? (h.actorType === 'candidate' ? 'The candidate' : 'System')} ·{' '}
                <time dateTime={h.at} title={formatIstDateTime(h.at)}>
                  {relativeTime(h.at)}
                </time>
              </p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function historyLine(h: ApplicationHistoryItem): string {
  if (h.fromStatus === null) return h.actorType === 'candidate' ? 'Applied' : 'Added to the job';
  if (h.fromStatus !== h.toStatus) {
    if (h.toStatus === 'active') return h.fromStatus === 'on_hold' ? 'Taken off hold' : 'Reopened';
    return APPLICATION_STATUS_LABEL[h.toStatus];
  }
  return `Moved to ${STAGE_DEFINITIONS[h.toStage].name}`;
}

function Actions({ detail: d }: { detail: ApplicationDetail }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [closing, setClosing] = useState<'reject' | 'withdraw' | null>(null);
  const can = (a: ApplicationDetail['can']['actions'][number]) => d.can.actions.includes(a);

  async function run(key: string, body: Omit<MoveApplicationInput, 'version'>, done: string) {
    setBusy(key);
    try {
      const saved = await api.internal.applications.move(d.id, { ...body, version: d.version });
      queryClient.setQueryData(applicationKey(d.id), saved);
      void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });
      setTarget('');
      toast.success(done);
    } catch (e) {
      toast.error(describeError(e));
      void queryClient.invalidateQueries({ queryKey: applicationKey(d.id) });
    } finally {
      setBusy(null);
    }
  }

  if (d.can.actions.length === 0) return null;
  return (
    <section className="grid gap-3 rounded-xl border bg-subtle p-4">
      {d.can.stages.length > 0 ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="move-stage" className="sr-only">
            Move to stage
          </label>
          <Select id="move-stage" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Move to stage…</option>
            {d.can.stages.map((s) => (
              <option key={s} value={s}>
                {STAGE_DEFINITIONS[s].name}
              </option>
            ))}
          </Select>
          <Button
            disabled={!target}
            loading={busy === 'move'}
            onClick={() =>
              void run(
                'move',
                { action: 'move', stage: target as (typeof d.can.stages)[number] },
                `Moved to ${STAGE_DEFINITIONS[target as (typeof d.can.stages)[number]].name}`,
              )
            }
          >
            Move
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {can('hold') ? (
          <Button
            variant="outline"
            size="sm"
            loading={busy === 'hold'}
            onClick={() => void run('hold', { action: 'hold' }, 'Put on hold')}
          >
            Put on hold
          </Button>
        ) : null}
        {can('resume') ? (
          <Button
            variant="outline"
            size="sm"
            loading={busy === 'resume'}
            onClick={() => void run('resume', { action: 'resume' }, 'Taken off hold')}
          >
            Take off hold
          </Button>
        ) : null}
        {can('reopen') ? (
          <Button
            variant="outline"
            size="sm"
            loading={busy === 'reopen'}
            onClick={() => void run('reopen', { action: 'reopen' }, 'Reopened')}
          >
            Reopen
          </Button>
        ) : null}
        {can('withdraw') ? (
          <Button variant="outline" size="sm" onClick={() => setClosing('withdraw')}>
            Candidate withdrew
          </Button>
        ) : null}
        {can('reject') ? (
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            onClick={() => setClosing('reject')}
          >
            Reject
          </Button>
        ) : null}
      </div>
      <ReasonDialog
        open={closing !== null}
        onOpenChange={(open) => (open ? null : setClosing(null))}
        title={closing === 'reject' ? 'Reject this application?' : 'Mark as withdrawn?'}
        description={
          closing === 'reject'
            ? 'The candidate is told "Not selected" two days later. A team lead can reopen it.'
            : 'Use this when the candidate dropped out. A team lead can reopen it.'
        }
        category={closing === 'reject' ? 'client_rejection' : 'candidate_drop'}
        confirmLabel={closing === 'reject' ? 'Reject' : 'Mark withdrawn'}
        withNote
        onConfirm={async (reasonId, note) => {
          const action = closing ?? 'reject';
          const saved = await api.internal.applications.move(d.id, {
            action,
            reasonId,
            ...(note ? { note } : {}),
            version: d.version,
          });
          queryClient.setQueryData(applicationKey(d.id), saved);
          void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });
          toast.success(action === 'reject' ? 'Rejected' : 'Marked withdrawn');
        }}
      />
    </section>
  );
}
