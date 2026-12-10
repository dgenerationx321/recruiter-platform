'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  APPLICATION_STAGES,
  type ApplicationStage,
  STAGE_DEFINITIONS,
  type StageNames,
  StageNamesSchema,
} from '@recruit/contracts';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FieldError,
  Input,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

/** FR-ADM-06: the client's own names for pipeline stages; blank keeps the default. */
export function StageNamesCard({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const api = useApiClient();
  const query = useQuery({
    queryKey: ['admin', 'stage-names', orgId],
    queryFn: () => api.admin.orgs.stageNames(orgId),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pipeline stage names</CardTitle>
        <CardDescription>
          Use this client&apos;s own words in the pipeline. Reports still group stages the same way.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-40" />
        ) : query.isError ? (
          <p className="text-sm text-destructive">{describeError(query.error)}</p>
        ) : (
          <StageNamesForm
            key={JSON.stringify(query.data)}
            orgId={orgId}
            initial={query.data}
            canManage={canManage}
          />
        )}
      </CardContent>
    </Card>
  );
}

function StageNamesForm({
  orgId,
  initial,
  canManage,
}: {
  orgId: string;
  initial: StageNames;
  canManage: boolean;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [names, setNames] = useState<StageNames>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const cleaned = Object.fromEntries(
      Object.entries(names).filter(([, v]) => typeof v === 'string' && v.trim() !== ''),
    );
    const parsed = StageNamesSchema.safeParse(cleaned);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the names');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      queryClient.setQueryData(
        ['admin', 'stage-names', orgId],
        await api.admin.orgs.updateStageNames(orgId, parsed.data),
      );
      toast.success('Stage names saved');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {APPLICATION_STAGES.map((stage: ApplicationStage) => (
          <label key={stage} className="grid gap-1 text-sm">
            <span className="text-muted-foreground">{STAGE_DEFINITIONS[stage].name}</span>
            <Input
              value={names[stage] ?? ''}
              placeholder={STAGE_DEFINITIONS[stage].name}
              maxLength={40}
              disabled={!canManage}
              onChange={(e) => setNames((cur) => ({ ...cur, [stage]: e.target.value }))}
            />
          </label>
        ))}
      </div>
      <FieldError>{error}</FieldError>
      {canManage ? (
        <Button className="justify-self-start" loading={busy} onClick={() => void save()}>
          Save names
        </Button>
      ) : null}
    </div>
  );
}
