'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import type { CreateOrgRequest } from '@recruit/contracts';
import { Alert, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { OrgForm, type OrgPayload } from './org-form';
import { orgKey } from './org-detail';
import { ORGS_KEY } from './orgs-list';

/** Strip nulls for create: the API treats missing optional fields as "not provided". */
function forCreate(payload: OrgPayload): CreateOrgRequest {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== null),
  ) as CreateOrgRequest;
}

export function NewOrgPage({ basePath = '/admin/orgs' }: { basePath?: string }) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  return (
    <div className="max-w-3xl">
      <PageHeading
        title="New client"
        description="Add the company first. You can invite their HR admin from the client page."
      />
      <OrgForm
        submitLabel="Create client"
        onCancel={() => router.push(basePath)}
        onSubmit={async (payload) => {
          const created = await api.admin.orgs.create(forCreate(payload));
          void queryClient.invalidateQueries({ queryKey: ORGS_KEY });
          toast.success(`${created.name} was added`);
          router.push(`${basePath}/${created.id}`);
        }}
      />
    </div>
  );
}

export function EditOrgPage({ id, basePath = '/admin/orgs' }: { id: string; basePath?: string }) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const org = useQuery({ queryKey: orgKey(id), queryFn: () => api.admin.orgs.get(id) });

  return (
    <div className="max-w-3xl">
      <PageHeading title={org.data ? `Edit ${org.data.name}` : 'Edit client'} />
      {org.isPending ? (
        <Skeleton className="h-96" />
      ) : org.isError ? (
        <Alert tone="error">{describeError(org.error)}</Alert>
      ) : (
        <OrgForm
          org={org.data}
          submitLabel="Save changes"
          onCancel={() => router.push(`${basePath}/${id}`)}
          onSubmit={async (payload) => {
            const updated = await api.admin.orgs.update(id, {
              version: org.data.version,
              ...payload,
            });
            queryClient.setQueryData(orgKey(id), updated);
            void queryClient.invalidateQueries({ queryKey: ORGS_KEY });
            toast.success('Changes saved');
            router.push(`${basePath}/${id}`);
          }}
        />
      )}
    </div>
  );
}
