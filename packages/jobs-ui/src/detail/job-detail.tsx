'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, formatIstDateTime, initials, relativeTime } from '@recruit/auth-ui';
import {
  ASSIGNMENT_ROLE_LABEL,
  type ClientJobDetail,
  EMPLOYMENT_TYPE_LABEL,
  type InternalJobDetail,
  type JobAction,
  type JobHistoryItem,
  JOB_STATUS_LABEL,
  JOB_VISIBILITY_LABEL,
  QUESTION_TYPE_LABEL,
  WORK_MODE_LABEL,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CircleCheck,
  Clock3,
  Columns3,
  Copy,
  IndianRupee,
  MapPin,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Send,
  Star,
  UsersRound,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { JobStatusBadge, PriorityBadge } from '../components/job-badges';
import { JobDescription } from '../components/rich-text-editor';
import { JOBS_KEY } from '../list/jobs-list';
import { deadlineLabel, formatCtc, formatExperience } from '../lib/format';
import { AssignDialog } from './assign-dialog';
import { CloseJobDialog, NoteDialog } from './job-dialogs';

type Detail = ClientJobDetail | InternalJobDetail;
type DialogKind = Exclude<JobAction, 'close'> | 'close' | 'publish' | 'assign' | null;

export const jobKey = (mode: string, id: string) => [...JOBS_KEY, mode, 'detail', id] as const;

/**
 * One job, for either portal: what it is, where it stands and what the viewer can do next.
 * Buttons follow `job.can` from the API; the API re-checks every action.
 */
export function JobDetailView({
  mode,
  jobId,
  basePath,
  canPublish = false,
  pipelineHref,
}: {
  mode: 'client' | 'internal';
  jobId: string;
  basePath: string;
  /** Approvers can take their own draft live in one step. */
  canPublish?: boolean;
  /** Our team's link to the job's candidates, when the viewer may see them. */
  pipelineHref?: string | undefined;
}) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [cloning, setCloning] = useState(false);
  const jobs = mode === 'client' ? api.client.jobs : api.internal.jobs;

  const query = useQuery({
    queryKey: jobKey(mode, jobId),
    queryFn: (): Promise<Detail> => jobs.get(jobId),
  });

  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <div className="grid gap-4">
        <BackLink href={basePath} />
        <Alert tone="error" title="This job could not be loaded">
          {describeError(query.error)}
        </Alert>
      </div>
    );
  }
  const job = query.data;
  const internal = 'priority' in job ? job : null;
  const can = job.can;

  function saved(updated: Detail, message: string) {
    queryClient.setQueryData(jobKey(mode, jobId), updated);
    void queryClient.invalidateQueries({ queryKey: [...JOBS_KEY, mode, 'list'] });
    toast.success(message);
  }

  async function transition(action: Exclude<JobAction, 'close'> | 'publish', note?: string) {
    const body = { version: job.version, ...(note ? { note } : {}) };
    const done: Record<typeof action, string> = {
      submit: 'Sent for approval',
      approve: 'Approved. The job is live.',
      publish: 'Published. The job is live.',
      request_changes: 'Sent back with your note',
      pause: 'Job put on hold',
      resume: 'Job is live again',
    };
    let updated: Detail;
    if (mode === 'internal') {
      const internalJobs = api.internal.jobs;
      updated =
        action === 'approve'
          ? await internalJobs.approve(jobId, body)
          : action === 'publish'
            ? await internalJobs.publish(jobId, body)
            : action === 'request_changes'
              ? await internalJobs.requestChanges(jobId, { version: job.version, note: note ?? '' })
              : await internalJobs[action](jobId, body);
    } else {
      if (action !== 'submit' && action !== 'pause' && action !== 'resume') return;
      updated = await api.client.jobs[action](jobId, body);
    }
    saved(updated, done[action]);
  }

  async function clone() {
    setCloning(true);
    try {
      const copy = await jobs.clone(jobId);
      void queryClient.invalidateQueries({ queryKey: [...JOBS_KEY, mode, 'list'] });
      toast.success('Copied into a new draft');
      router.push(`${basePath}/${copy.id}/edit`);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setCloning(false);
    }
  }

  const has = (action: JobAction) => can.actions.includes(action);
  const isOwnDraft = has('submit');
  const primary: ReactNode = has('approve') ? (
    <Button onClick={() => setDialog('approve')}>
      <CircleCheck aria-hidden /> Approve and publish
    </Button>
  ) : isOwnDraft && mode === 'internal' && canPublish ? (
    <Button onClick={() => setDialog('publish')}>
      <Send aria-hidden /> Publish
    </Button>
  ) : isOwnDraft ? (
    <Button onClick={() => setDialog('submit')}>
      <Send aria-hidden /> Submit for approval
    </Button>
  ) : has('resume') ? (
    <Button onClick={() => setDialog('resume')}>
      <Play aria-hidden /> Resume
    </Button>
  ) : null;

  const menu: {
    key: string;
    label: string;
    icon: ReactNode;
    onSelect: () => void;
    danger?: boolean;
  }[] = [
    ...(has('request_changes')
      ? [
          {
            key: 'changes',
            label: 'Request changes',
            icon: <Pencil />,
            onSelect: () => setDialog('request_changes'),
          },
        ]
      : []),
    ...(isOwnDraft && mode === 'internal' && canPublish
      ? [
          {
            key: 'submit',
            label: 'Submit for approval',
            icon: <Send />,
            onSelect: () => setDialog('submit'),
          },
        ]
      : []),
    ...(has('pause')
      ? [
          {
            key: 'pause',
            label: 'Put on hold',
            icon: <Pause />,
            onSelect: () => setDialog('pause'),
          },
        ]
      : []),
    ...(can.clone
      ? [
          {
            key: 'clone',
            label: cloning ? 'Copying…' : 'Duplicate as new draft',
            icon: <Copy />,
            onSelect: () => void clone(),
          },
        ]
      : []),
    ...(has('close')
      ? [
          {
            key: 'close',
            label: job.status === 'live' || job.status === 'on_hold' ? 'Close job' : 'Withdraw job',
            icon: <XCircle />,
            onSelect: () => setDialog('close'),
            danger: true,
          },
        ]
      : []),
  ];

  const lastChangeRequest = [...job.history].reverse().find((h) => h.action === 'request_changes');
  const deadline = deadlineLabel(job.closesAt);

  return (
    <div className="grid gap-6">
      <BackLink href={basePath} />

      <header className="grid gap-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="grid min-w-0 gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <JobStatusBadge status={job.status} />
              {internal ? <PriorityBadge priority={internal.priority} /> : null}
              {job.visibility !== 'public' ? (
                <Badge>{JOB_VISIBILITY_LABEL[job.visibility]}</Badge>
              ) : null}
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] break-words sm:text-[1.75rem]">
              {job.title}
            </h1>
            {mode === 'internal' ? (
              <p className="flex items-center gap-1.5 text-[15px] text-muted-foreground">
                <Building2 className="size-4" aria-hidden /> {job.client.name}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pipelineHref ? (
              <Button asChild>
                <Link href={pipelineHref}>
                  <Columns3 aria-hidden /> Candidates
                </Link>
              </Button>
            ) : null}
            {can.edit ? (
              <Button variant="outline" asChild>
                <Link href={`${basePath}/${job.id}/edit`}>
                  <Pencil aria-hidden /> Edit
                </Link>
              </Button>
            ) : null}
            {mode === 'internal' && can.assign ? (
              <Button variant="outline" onClick={() => setDialog('assign')}>
                <UsersRound aria-hidden /> Assign
              </Button>
            ) : null}
            {primary}
            {menu.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="More actions">
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {menu.map((item) => (
                    <DropdownMenuItem
                      key={item.key}
                      onSelect={item.onSelect}
                      className={
                        item.danger ? 'text-destructive [&_svg]:text-destructive' : undefined
                      }
                    >
                      {item.icon}
                      {item.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 lg:grid-cols-6">
          <Fact icon={<MapPin />} label="Location" value={places(job)} />
          <Fact
            icon={<BriefcaseBusiness />}
            label="Type"
            value={`${EMPLOYMENT_TYPE_LABEL[job.employmentType]} · ${WORK_MODE_LABEL[job.workMode]}`}
          />
          <Fact
            icon={<Star />}
            label="Experience"
            value={formatExperience(job.minExpMonths, job.maxExpMonths)}
          />
          <Fact
            icon={<IndianRupee />}
            label="CTC"
            value={formatCtc(job.minCtcPaise, job.maxCtcPaise)}
          />
          <Fact icon={<UsersRound />} label="Openings" value={String(job.openings)} />
          <Fact icon={<CalendarClock />} label="Deadline" value={deadline ?? 'None'} />
        </dl>
      </header>

      {job.status === 'changes_requested' && lastChangeRequest ? (
        <Alert tone="warning" title="Changes requested">
          {lastChangeRequest.note}
          {can.edit ? (
            <span className="mt-1 block">Edit the job, then submit it again.</span>
          ) : null}
        </Alert>
      ) : null}
      {job.status === 'pending_approval' && mode === 'client' ? (
        <Alert tone="info" title="Waiting for approval">
          Our team reviews new jobs, usually within one working day. You will see it go live here.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Job description</CardTitle>
            </CardHeader>
            <CardContent>
              <JobDescription html={job.description} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Skills</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-wrap gap-2">
                {job.skills.map((skill) => (
                  <li key={skill.id}>
                    <Badge
                      tone={skill.isMustHave ? 'brand' : 'neutral'}
                      className="px-3 py-1 text-[13px]"
                    >
                      {skill.isMustHave ? (
                        <Star className="size-3 fill-current" aria-hidden />
                      ) : null}
                      {skill.name}
                      {skill.isMustHave ? <span className="sr-only"> (must-have)</span> : null}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {job.questions.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Screening questions</CardTitle>
              </CardHeader>
              <CardContent>
                <ol className="grid gap-3">
                  {job.questions.map((q, i) => (
                    <li key={q.id} className="grid gap-1 rounded-lg border bg-subtle/60 p-3.5">
                      <p className="font-medium">
                        <span className="text-muted-foreground">{i + 1}. </span>
                        {q.prompt}
                      </p>
                      <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        <span>{QUESTION_TYPE_LABEL[q.type]}</span>
                        {q.options.length > 0 ? <span>{q.options.join(' · ')}</span> : null}
                        {q.isRequired ? <span>Required</span> : <span>Optional</span>}
                        {q.isKnockout ? (
                          <span className="font-semibold text-warning-foreground">
                            Knockout: {knockoutRule(q.type, q.expectedAnswer)}
                          </span>
                        ) : null}
                      </p>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="grid gap-6">
          {internal ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="text-base">Team</CardTitle>
              </CardHeader>
              <CardContent className="pt-3">
                {internal.assignees.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nobody is assigned yet.
                    {can.assign ? ' Use Assign to add recruiters and a screener.' : ''}
                  </p>
                ) : (
                  <ul className="grid gap-3">
                    {internal.assignees.map((a) => (
                      <li key={a.user.id} className="flex items-center gap-3">
                        <span
                          aria-hidden
                          className="flex size-8 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-soft-foreground"
                        >
                          {initials(a.user.fullName, a.user.email)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">
                            {a.user.fullName ?? a.user.email}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {ASSIGNMENT_ROLE_LABEL[a.role]}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {internal.slaHours ? (
                  <p className="mt-4 flex items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
                    <Clock3 className="size-4" aria-hidden /> First submission within{' '}
                    {internal.slaHours} hours
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Activity</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <Timeline history={job.history} />
            </CardContent>
          </Card>
        </aside>
      </div>

      <NoteDialog
        open={dialog === 'submit'}
        onOpenChange={(o) => setDialog(o ? 'submit' : null)}
        title="Submit for approval"
        description="You can’t edit the job while it is being reviewed."
        confirmLabel="Submit"
        onConfirm={(note) => transition('submit', note)}
      />
      <NoteDialog
        open={dialog === 'approve'}
        onOpenChange={(o) => setDialog(o ? 'approve' : null)}
        title="Approve and publish"
        description={
          job.visibility === 'internal'
            ? 'The job goes live for our team. It stays off the job board.'
            : 'The job goes live and appears on the job board.'
        }
        confirmLabel="Approve"
        onConfirm={(note) => transition('approve', note)}
      />
      <NoteDialog
        open={dialog === 'publish'}
        onOpenChange={(o) => setDialog(o ? 'publish' : null)}
        title="Publish this job"
        description="It goes live now. History records both the submission and your approval."
        confirmLabel="Publish"
        onConfirm={(note) => transition('publish', note)}
      />
      <NoteDialog
        open={dialog === 'request_changes'}
        onOpenChange={(o) => setDialog(o ? 'request_changes' : null)}
        title="Request changes"
        description="The job goes back to its author with your note."
        confirmLabel="Send back"
        noteLabel="What needs to change"
        noteHint="Be specific, e.g. “Add the CTC range for the senior band.”"
        noteRequired
        onConfirm={(note) => transition('request_changes', note)}
      />
      <NoteDialog
        open={dialog === 'pause'}
        onOpenChange={(o) => setDialog(o ? 'pause' : null)}
        title="Put this job on hold"
        description="It leaves the job board. Candidates already in the pipeline are kept."
        confirmLabel="Put on hold"
        noteHint="For example, “Hiring freeze until April”."
        onConfirm={(note) => transition('pause', note)}
      />
      <NoteDialog
        open={dialog === 'resume'}
        onOpenChange={(o) => setDialog(o ? 'resume' : null)}
        title="Resume hiring"
        description="The job goes live again."
        confirmLabel="Resume"
        onConfirm={(note) => transition('resume', note)}
      />
      {dialog === 'close' ? (
        <CloseJobDialog
          open
          onOpenChange={(o) => setDialog(o ? 'close' : null)}
          status={job.status === 'closed' ? 'cancelled' : job.status}
          onConfirm={async (input) => {
            const updated = await jobs.close(jobId, { version: job.version, ...input });
            saved(updated, 'Job closed');
          }}
        />
      ) : null}
      {internal && dialog === 'assign' ? (
        <AssignDialog
          open
          onOpenChange={(o) => setDialog(o ? 'assign' : null)}
          job={internal}
          onSaved={(updated) => saved(updated, 'Team updated')}
        />
      ) : null}
    </div>
  );
}

function places(job: Detail): string {
  const names = job.locations.map((l) => l.name);
  if (names.length === 0) return job.workMode === 'remote' ? 'Remote' : 'Not set';
  return names.length > 2
    ? `${names.slice(0, 2).join(', ')} +${names.length - 2}`
    : names.join(', ');
}

function knockoutRule(type: string, expected: string | string[] | null): string {
  if (Array.isArray(expected)) return `must choose ${expected.join(' or ')}`;
  if (type === 'yes_no') return `must answer ${expected === 'no' ? 'No' : 'Yes'}`;
  if (type === 'number') return `at least ${expected ?? ''}`;
  return '';
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="grid gap-1 bg-card px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase [&_svg]:size-3.5">
        <span aria-hidden>{icon}</span>
        {label}
      </dt>
      <dd className="truncate text-sm font-semibold" title={value}>
        {value}
      </dd>
    </div>
  );
}

const ACTION_TEXT: Record<JobHistoryItem['action'], string> = {
  create: 'Created as a draft',
  clone: 'Created as a copy',
  submit: 'Submitted for approval',
  approve: 'Approved and published',
  request_changes: 'Sent back for changes',
  pause: 'Put on hold',
  resume: 'Resumed',
  close: 'Closed',
};

function Timeline({ history }: { history: JobHistoryItem[] }) {
  const items = [...history].reverse();
  return (
    <ol className="relative grid gap-5 border-l pl-5">
      {items.map((h) => (
        <li key={h.id} className="relative grid gap-0.5">
          <span
            aria-hidden
            className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-card bg-primary ring-1 ring-border"
          />
          <p className="text-sm font-semibold">
            {h.action === 'close'
              ? `Closed as ${JOB_STATUS_LABEL[h.toStatus].toLowerCase()}`
              : ACTION_TEXT[h.action]}
          </p>
          <p className="text-xs text-muted-foreground">
            {h.actor?.fullName ?? h.actor?.email ?? 'System'}
            {h.actorType === 'client' ? ' (client)' : ''} ·{' '}
            <time dateTime={h.at} title={formatIstDateTime(h.at)}>
              {relativeTime(h.at)}
            </time>
          </p>
          {h.reason ? <p className="text-sm">{h.reason.name}</p> : null}
          {h.note ? (
            <p className="mt-1 rounded-md bg-subtle px-3 py-2 text-sm text-muted-foreground">
              {h.note}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden /> All jobs
    </Link>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-6" aria-busy aria-label="Loading job">
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-20" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
