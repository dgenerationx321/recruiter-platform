'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
// The form builds the payload for its mode, so each call below receives the matching shape.
import type {
  ClientJobDetail,
  CreateClientJobInput,
  CreateInternalJobInput,
  InternalJobDetail,
  UpdateClientJobInput,
} from '@recruit/contracts';
import { Alert, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { jobKey } from '../detail/job-detail';
import { JOBS_KEY } from '../list/jobs-list';
import { JobForm, type JobFormAction, type JobFormIntent, type JobPayload } from './job-form';

type Mode = 'client' | 'internal';
type Detail = ClientJobDetail | InternalJobDetail;

const DONE: Record<JobFormIntent, string> = {
  draft: 'Draft saved',
  save: 'Changes saved',
  submit: 'Sent for approval',
  publish: 'Published. The job is live.',
};

/** Create, then take the follow-up step the user chose (submit or publish) on the new job. */
function useFollowUp(mode: Mode) {
  const api = useApiClient();
  return async (job: Detail, intent: JobFormIntent): Promise<Detail> => {
    const body = { version: job.version };
    if (intent === 'submit') {
      return mode === 'client'
        ? api.client.jobs.submit(job.id, body)
        : api.internal.jobs.submit(job.id, body);
    }
    if (intent === 'publish' && mode === 'internal') return api.internal.jobs.publish(job.id, body);
    return job;
  };
}

export function NewJobPage({
  mode,
  basePath,
  canPublish = false,
}: {
  mode: Mode;
  basePath: string;
  canPublish?: boolean;
}) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const followUp = useFollowUp(mode);

  const actions: JobFormAction[] = [
    { intent: 'draft', label: 'Save draft' },
    mode === 'internal' && canPublish
      ? { intent: 'publish', label: 'Publish', primary: true }
      : { intent: 'submit', label: 'Submit for approval', primary: true },
  ];

  async function submit(payload: JobPayload, intent: JobFormIntent) {
    const created: Detail =
      mode === 'client'
        ? await api.client.jobs.create(payload as CreateClientJobInput)
        : await api.internal.jobs.create(payload as CreateInternalJobInput);
    let job = created;
    try {
      job = await followUp(created, intent);
    } catch (e) {
      // The draft exists; say what failed and open it rather than losing the work.
      toast.error(`Draft saved, but ${describeError(e).toLowerCase()}`);
    }
    queryClient.setQueryData(jobKey(mode, job.id), job);
    void queryClient.invalidateQueries({ queryKey: [...JOBS_KEY, mode, 'list'] });
    if (job === created && intent !== 'draft') router.push(`${basePath}/${job.id}`);
    else {
      toast.success(DONE[intent]);
      router.push(`${basePath}/${job.id}`);
    }
  }

  return (
    <>
      <PageHeading
        title="New job"
        description={
          mode === 'client'
            ? 'Describe the role. Our team reviews it before it goes live on the job board.'
            : 'Raise a job for a client. Approvers can publish it straight away.'
        }
      />
      <JobForm
        mode={mode}
        actions={actions}
        onSubmit={submit}
        onCancel={() => router.push(basePath)}
      />
    </>
  );
}

export function EditJobPage({
  mode,
  jobId,
  basePath,
}: {
  mode: Mode;
  jobId: string;
  basePath: string;
}) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const followUp = useFollowUp(mode);
  const query = useQuery({
    queryKey: jobKey(mode, jobId),
    queryFn: (): Promise<Detail> =>
      mode === 'client' ? api.client.jobs.get(jobId) : api.internal.jobs.get(jobId),
  });

  if (query.isPending) {
    return (
      <div className="grid gap-4" aria-busy aria-label="Loading job">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (query.isError) return <Alert tone="error">{describeError(query.error)}</Alert>;

  const job = query.data;
  if (!job.can.edit) {
    return (
      <Alert tone="warning" title="This job can’t be edited now">
        {mode === 'client'
          ? 'Jobs can be changed while they are drafts or after our team asks for changes.'
          : 'Closed jobs are read-only.'}
      </Alert>
    );
  }

  const canSubmit = job.can.actions.includes('submit');
  const actions: JobFormAction[] = canSubmit
    ? [
        { intent: 'save', label: 'Save draft' },
        { intent: 'submit', label: 'Save and submit', primary: true },
      ]
    : [{ intent: 'save', label: 'Save changes', primary: true }];

  async function submit(payload: JobPayload, intent: JobFormIntent) {
    const body = { ...payload, version: job.version };
    const saved: Detail =
      mode === 'client'
        ? await api.client.jobs.update(jobId, body as UpdateClientJobInput)
        : await api.internal.jobs.update(jobId, body);
    const final = await followUp(saved, intent);
    queryClient.setQueryData(jobKey(mode, jobId), final);
    void queryClient.invalidateQueries({ queryKey: [...JOBS_KEY, mode, 'list'] });
    toast.success(DONE[intent]);
    router.push(`${basePath}/${jobId}`);
  }

  return (
    <>
      <PageHeading title={`Edit ${job.title}`} />
      <JobForm
        mode={mode}
        job={job}
        actions={actions}
        onSubmit={submit}
        onCancel={() => router.push(`${basePath}/${jobId}`)}
      />
    </>
  );
}
