'use client';

import { ApiError } from '@recruit/auth-client';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import type { UpdateCandidateInput } from '@recruit/contracts';
import { Alert, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { CANDIDATES_KEY, candidateKey } from '../lib/format';
import { ProfileForm } from './profile-form';

/** A 409 from dedupe rule 1 names the existing profile; offer it instead of a dead end. */
function duplicateNotice(error: unknown, basePath: string): ReactNode {
  if (!(error instanceof ApiError) || error.code !== 'CANDIDATE_DUPLICATE') return null;
  const id = error.details?.candidateId;
  return (
    <DuplicateNotice
      message={error.message}
      href={typeof id === 'string' ? `${basePath}/${id}` : null}
    />
  );
}

function DuplicateNotice({ message, href }: { message: string; href: string | null }) {
  return (
    <>
      {message}.{' '}
      {href ? (
        <Link href={href} className="font-semibold underline underline-offset-2">
          Open that profile
        </Link>
      ) : null}
    </>
  );
}

/** FR-REC-07: add a candidate by hand. A resume can be uploaded on the profile right after. */
export function NewCandidatePage({ basePath }: { basePath: string }) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  return (
    <div className="grid gap-6">
      <PageHeading
        title="Add candidate"
        description="Name and an email or mobile number are enough to start. Upload their resume next and the rest fills in."
      />
      <ProfileForm
        contactMode="create"
        submitLabel="Add candidate"
        renderError={(e) => duplicateNotice(e, basePath)}
        onCancel={() => router.push(basePath)}
        onSubmit={async (payload) => {
          const created = await api.internal.candidates.create(payload);
          queryClient.setQueryData(candidateKey(created.id), created);
          void queryClient.invalidateQueries({ queryKey: [...CANDIDATES_KEY, 'search'] });
          toast.success('Candidate added');
          router.push(`${basePath}/${created.id}`);
        }}
      />
    </div>
  );
}

export function EditCandidatePage({ id, basePath }: { id: string; basePath: string }) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: candidateKey(id),
    queryFn: () => api.internal.candidates.get(id),
  });

  if (query.isPending) {
    return (
      <div className="grid gap-6" aria-busy aria-label="Loading candidate">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <Alert tone="error" title="This candidate could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const candidate = query.data;
  if (!candidate.can.edit) {
    return <Alert tone="warning" title="You can view this profile but not edit it" />;
  }

  return (
    <div className="grid gap-6">
      <PageHeading
        title={`Edit ${candidate.fullName ?? 'candidate'}`}
        description="Changes are saved together. Someone else editing at the same time is caught before anything is overwritten."
      />
      <ProfileForm
        initial={candidate}
        contactMode="replace"
        maskedContact={candidate.contact}
        submitLabel="Save changes"
        renderError={(e) => duplicateNotice(e, basePath)}
        onCancel={() => router.push(`${basePath}/${id}`)}
        onSubmit={async (payload) => {
          const body: UpdateCandidateInput = { ...payload, version: candidate.version };
          const saved = await api.internal.candidates.update(id, body);
          queryClient.setQueryData(candidateKey(id), saved);
          void queryClient.invalidateQueries({ queryKey: [...CANDIDATES_KEY, 'search'] });
          toast.success('Changes saved');
          router.push(`${basePath}/${id}`);
        }}
      />
    </div>
  );
}
