'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError, ExportButton, relativeTime, useFeature } from '@recruit/auth-ui';
import {
  APPLICATION_STATUS_LABEL,
  type ApplicationCard as Card,
  type ApplicationStage,
  type ApplicationStatus,
  type BulkMoveInput,
  MANUAL_STAGES,
  type PipelineSummary,
  STAGE_DEFINITIONS,
} from '@recruit/contracts';
import { Alert, Badge, Button, cn, Select, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Lock, Send, Sparkles, TriangleAlert, UserPlus, Wand2, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { SendMessageDialog } from '../communications/send-message-dialog';
import { PIPELINE_KEY, pipelineKey } from '../lib/keys';
import { ReasonDialog } from '../lib/reason-dialog';
import { AddCandidatesDialog } from './add-candidates-dialog';
import { MatchesDialog } from './matches-dialog';
import { ApplicationCard } from './application-card';
import { ApplicationDrawer } from './application-drawer';
import { RubricPanel } from './rubric-panel';

const STATUS_TABS: ApplicationStatus[] = ['active', 'on_hold', 'rejected', 'withdrawn', 'hired'];

/**
 * FR-REC-09: a job's candidates. Active applications on a board by stage (drag, or "Move to"
 * from the keyboard); on hold, rejected, withdrawn and hired as lists. Select cards for bulk
 * actions; open one for its answers, history and every action.
 */
export function PipelineView({
  jobId,
  jobPath,
  candidatesPath,
  initialOpen = null,
}: {
  jobId: string;
  jobPath: string;
  candidatesPath: string;
  /** An application to open on arrival, e.g. from the QC queue. */
  initialOpen?: string | null;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<ApplicationStatus>('active');
  const [open, setOpen] = useState<string | null>(initialOpen);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [messaging, setMessaging] = useState(false);
  const [matching, setMatching] = useState(false);
  const matchingOn = useFeature('aiMatching');
  const canScreen = useCan('screening.ai.run');
  const [screening, setScreening] = useState(false);
  const summary = useQuery({
    queryKey: [...pipelineKey(jobId), 'summary'],
    queryFn: () => api.internal.applications.pipeline(jobId),
  });
  const cards = useQuery({
    queryKey: [...pipelineKey(jobId), 'cards', status],
    queryFn: () => api.internal.applications.list(jobId, { status, limit: 200 }),
  });

  const refresh = () => void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });

  async function moveMany(
    body: Omit<BulkMoveInput, 'applicationIds'>,
    ids: string[],
    done: string,
  ) {
    try {
      const result = await api.internal.applications.moveMany(jobId, {
        ...body,
        applicationIds: ids,
      });
      refresh();
      setSelected(new Set());
      if (result.failed.length === 0) toast.success(`${done}: ${result.moved.length}`);
      else
        toast.warning(
          `${result.moved.length} done, ${result.failed.length} not: ${result.failed[0]?.message ?? ''}`,
        );
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  if (summary.isPending) {
    return (
      <div className="grid gap-6" aria-busy aria-label="Loading pipeline">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-12" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (summary.isError) {
    return (
      <Alert tone="error" title="The pipeline could not be loaded">
        {describeError(summary.error)}
      </Alert>
    );
  }
  const s = summary.data;

  return (
    <div className="grid min-w-0 gap-5">
      <Link
        href={jobPath}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Job details
      </Link>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{s.job.title}</h1>
          <p className="text-[15px] text-muted-foreground">
            {s.job.clientName} · {s.statuses.active} active candidate
            {s.statuses.active === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start">
          {Object.values(s.statuses).some((n) => n > 0) ? (
            <ExportButton
              size="default"
              start={() => api.internal.applications.exportPipeline(jobId)}
            />
          ) : null}
          {canScreen ? (
            <Button
              variant="outline"
              loading={screening}
              onClick={() => {
                setScreening(true);
                api.internal.screening
                  .screenJob(jobId, { scope: 'unscored' })
                  .then((r) => {
                    toast.success(
                      r.queued === 0
                        ? 'Everyone is already scored'
                        : `Scoring ${r.queued} application${r.queued === 1 ? '' : 's'}`,
                    );
                    setTimeout(refresh, 4_000);
                  })
                  .catch((e: unknown) => toast.error(describeError(e)))
                  .finally(() => setScreening(false));
              }}
            >
              <Sparkles aria-hidden /> Screen unscored
            </Button>
          ) : null}
          {s.can.tag ? (
            <>
              {matchingOn ? (
                <Button variant="outline" onClick={() => setMatching(true)}>
                  <Wand2 aria-hidden /> Find matches
                </Button>
              ) : null}
              <Button onClick={() => setAdding(true)}>
                <UserPlus aria-hidden /> Add candidates
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <RubricPanel jobId={jobId} />

      <nav aria-label="Status" className="-mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-1">
          {STATUS_TABS.map((t) => (
            <li key={t}>
              <button
                type="button"
                aria-current={status === t ? 'page' : undefined}
                onClick={() => {
                  setStatus(t);
                  setSelected(new Set());
                }}
                className={cn(
                  '-mb-px inline-flex h-11 cursor-pointer items-center gap-1.5 border-b-2 px-3 text-sm font-semibold whitespace-nowrap',
                  status === t
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {APPLICATION_STATUS_LABEL[t]}
                <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
                  {s.statuses[t]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {selected.size > 0 ? (
        <BulkBar
          count={selected.size}
          status={status}
          summary={s}
          onClear={() => setSelected(new Set())}
          onRun={(body, done) => moveMany(body, [...selected], done)}
          onMessage={() => setMessaging(true)}
        />
      ) : null}
      <SendMessageDialog
        open={messaging}
        onOpenChange={setMessaging}
        jobId={jobId}
        applicationIds={[...selected]}
        onSent={(r) => {
          if (r.skipped.length === 0) setSelected(new Set());
        }}
      />

      {cards.isPending ? (
        <Skeleton className="h-96" aria-busy aria-label="Loading candidates" />
      ) : cards.isError ? (
        <Alert tone="error" title="The candidates could not be loaded">
          {describeError(cards.error)}
        </Alert>
      ) : status === 'active' ? (
        <Board
          summary={s}
          cards={cards.data.items}
          selected={selected}
          onSelect={(id, on) =>
            setSelected((cur) => {
              const next = new Set(cur);
              if (on) next.add(id);
              else next.delete(id);
              return next;
            })
          }
          onOpen={setOpen}
          onMove={(id, stage) =>
            void moveMany(
              { action: 'move', stage },
              [id],
              `Moved to ${STAGE_DEFINITIONS[stage].name}`,
            )
          }
        />
      ) : (
        <ListView cards={cards.data.items} onOpen={setOpen} status={status} />
      )}

      <ApplicationDrawer
        applicationId={open}
        onClose={() => setOpen(null)}
        candidatesPath={candidatesPath}
      />
      <AddCandidatesDialog jobId={jobId} open={adding} onOpenChange={setAdding} />
      <MatchesDialog jobId={jobId} open={matching} onOpenChange={setMatching} />
    </div>
  );
}

function Board({
  summary,
  cards,
  selected,
  onSelect,
  onOpen,
  onMove,
}: {
  summary: PipelineSummary;
  cards: Card[];
  selected: Set<string>;
  onSelect: (id: string, on: boolean) => void;
  onOpen: (id: string) => void;
  onMove: (id: string, stage: ApplicationStage) => void;
}) {
  const [over, setOver] = useState<ApplicationStage | null>(null);
  // Manual stages always show; workflow stages once something is in them.
  const columns = summary.stages.filter((st) => st.entry === 'manual' || st.count > 0);
  const byStage = new Map<ApplicationStage, Card[]>();
  // Best-ranked first; unscored after, newest first as listed.
  const ranked = [...cards].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  for (const card of ranked) byStage.set(card.stage, [...(byStage.get(card.stage) ?? []), card]);

  if (cards.length === 0) {
    return (
      <div className="grid justify-items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-14 text-center">
        <p className="font-semibold">No active candidates yet</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          Applicants from the job board land here, and so do candidates you add from the database.
        </p>
      </div>
    );
  }

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      <div className="flex min-w-max gap-3">
        {columns.map((col) => {
          const manual = col.entry === 'manual';
          const list = byStage.get(col.key) ?? [];
          return (
            <section
              key={col.key}
              aria-label={`${col.name}, ${list.length}`}
              onDragOver={(e) => {
                if (!manual || !summary.can.move) return;
                e.preventDefault();
                setOver(col.key);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                setOver(null);
                const id = e.dataTransfer.getData('application/x-card');
                const card = cards.find((c) => c.id === id);
                if (manual && card && card.stage !== col.key) onMove(id, col.key);
              }}
              className={cn(
                'flex w-72 shrink-0 flex-col gap-2 rounded-xl border bg-subtle/60 p-2 transition-colors',
                over === col.key && 'border-primary bg-primary-soft/40',
              )}
            >
              <h2 className="flex items-center justify-between gap-2 px-1.5 pt-1 text-sm font-semibold">
                <span className="flex items-center gap-1.5">
                  {col.name}
                  {manual ? null : (
                    <Lock
                      className="size-3.5 text-muted-foreground"
                      aria-label="Set by its own step"
                    />
                  )}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">{list.length}</span>
              </h2>
              <ul className="grid gap-2">
                {list.map((card) => (
                  <li key={card.id}>
                    <ApplicationCard
                      card={card}
                      selected={selected.has(card.id)}
                      onSelect={(on) => onSelect(card.id, on)}
                      onOpen={() => onOpen(card.id)}
                      onMove={(stage) => onMove(card.id, stage)}
                      canMove={summary.can.move}
                    />
                  </li>
                ))}
              </ul>
              {list.length === 0 && manual ? (
                <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                  Drop a card here
                </p>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function ListView({
  cards,
  onOpen,
  status,
}: {
  cards: Card[];
  onOpen: (id: string) => void;
  status: ApplicationStatus;
}) {
  if (cards.length === 0) {
    return (
      <p className="rounded-xl border border-dashed bg-card px-6 py-10 text-center text-sm text-muted-foreground">
        No {APPLICATION_STATUS_LABEL[status].toLowerCase()} applications.
      </p>
    );
  }
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {cards.map((card) => (
        <li key={card.id}>
          <button
            type="button"
            onClick={() => onOpen(card.id)}
            className="flex w-full cursor-pointer flex-col gap-1 px-4 py-3 text-left hover:bg-subtle focus-visible:outline-2 focus-visible:outline-ring sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate font-semibold">
                {card.candidate.fullName ?? 'Name not given'}
              </span>
              <span className="truncate text-sm text-muted-foreground">
                {card.candidate.currentTitle ?? card.candidate.headline ?? '—'}
              </span>
            </span>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              {card.knockoutFailed ? (
                <TriangleAlert
                  className="size-4 text-destructive"
                  aria-label="Missed a knockout question"
                />
              ) : null}
              <Badge>{STAGE_DEFINITIONS[card.stage].name}</Badge>
              <span>{relativeTime(card.lastStageChangeAt)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function BulkBar({
  count,
  status,
  summary,
  onClear,
  onRun,
  onMessage,
}: {
  count: number;
  status: ApplicationStatus;
  summary: PipelineSummary;
  onClear: () => void;
  onRun: (body: Omit<BulkMoveInput, 'applicationIds'>, done: string) => Promise<void>;
  onMessage: () => void;
}) {
  const [stage, setStage] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const canMessage = useCan('communications.message.send');
  if (!summary.can.move && !canMessage) return null;
  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2 shadow-pop"
    >
      <span className="px-2 text-sm font-semibold">{count} selected</span>
      {summary.can.move && status === 'active' ? (
        <>
          <label htmlFor="bulk-stage" className="sr-only">
            Move selected to
          </label>
          <Select
            id="bulk-stage"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="h-9 w-44 text-sm"
          >
            <option value="">Move to…</option>
            {MANUAL_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_DEFINITIONS[s].name}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            disabled={!stage}
            onClick={() => {
              const target = stage as ApplicationStage;
              void onRun(
                { action: 'move', stage: target },
                `Moved to ${STAGE_DEFINITIONS[target].name}`,
              );
              setStage('');
            }}
          >
            Move
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void onRun({ action: 'hold' }, 'Put on hold')}
          >
            Hold
          </Button>
        </>
      ) : summary.can.move && status === 'on_hold' ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void onRun({ action: 'resume' }, 'Taken off hold')}
        >
          Take off hold
        </Button>
      ) : null}
      {summary.can.move && (status === 'active' || status === 'on_hold') ? (
        <Button
          size="sm"
          variant="outline"
          className="text-destructive"
          onClick={() => setRejecting(true)}
        >
          Reject
        </Button>
      ) : null}
      {canMessage && (status === 'active' || status === 'on_hold') ? (
        <Button size="sm" variant="outline" onClick={onMessage}>
          <Send aria-hidden /> Message
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" onClick={onClear} className="ml-auto">
        <X aria-hidden /> Clear
      </Button>
      <ReasonDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title={`Reject ${count} application${count === 1 ? '' : 's'}?`}
        description='Each candidate is told "Not selected" two days later. A team lead can reopen them.'
        category="client_rejection"
        confirmLabel="Reject"
        withNote
        onConfirm={(reasonId, note) =>
          onRun({ action: 'reject', reasonId, ...(note ? { note } : {}) }, 'Rejected')
        }
      />
    </div>
  );
}
