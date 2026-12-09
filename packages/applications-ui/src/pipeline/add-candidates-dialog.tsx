'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { formatExpMonths } from '@recruit/candidates-ui';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Input,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { PIPELINE_KEY } from '../lib/keys';

/** FR-REC-08: find candidates by name and add them to the job as "Sourced". */
export function AddCandidatesDialog({
  jobId,
  open,
  onOpenChange,
}: {
  jobId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const term = useDeferredValue(q.trim());
  const [picked, setPicked] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const results = useQuery({
    queryKey: ['candidates', 'pick', term],
    queryFn: () => api.internal.candidates.list({ q: term, limit: 20 }),
    enabled: open,
  });

  function toggle(id: string, name: string, on: boolean) {
    setPicked((current) => {
      const next = new Map(current);
      if (on) next.set(id, name);
      else next.delete(id);
      return next;
    });
  }

  async function add() {
    setBusy(true);
    try {
      const result = await api.internal.applications.tag(jobId, {
        candidateIds: [...picked.keys()],
      });
      void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });
      const already = result.skipped.filter((s) => s.reason === 'already_tagged').length;
      toast.success(
        `${result.created.length} added to the job${already > 0 ? `; ${already} already on it` : ''}`,
      );
      setPicked(new Map());
      setQ('');
      onOpenChange(false);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader
          title="Add candidates"
          description="They join the pipeline at New, marked as sourced by you."
        />
        <DialogBody className="grid gap-4">
          <label className="relative block">
            <span className="sr-only">Search candidates by name</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name"
              className="pl-9"
            />
          </label>
          {results.isPending ? (
            <div className="grid gap-2" aria-busy aria-label="Searching">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : results.isError ? (
            <Alert tone="error" title="Search failed">
              {describeError(results.error)}
            </Alert>
          ) : results.data.items.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No candidates match.</p>
          ) : (
            <ul className="grid max-h-80 gap-1 overflow-y-auto">
              {results.data.items.map((c) => {
                const name = c.fullName ?? 'Name not given';
                return (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-subtle">
                      <Checkbox
                        checked={picked.has(c.id)}
                        onCheckedChange={(v) => toggle(c.id, name, v === true)}
                      />
                      <span className="grid min-w-0 gap-0.5">
                        <span className="truncate text-sm font-semibold">{name}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {[
                            c.currentTitle,
                            c.totalExpMonths !== null ? formatExpMonths(c.totalExpMonths) : null,
                            c.currentLocation?.name,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'No details yet'}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button disabled={picked.size === 0} loading={busy} onClick={() => void add()}>
            {picked.size === 0 ? 'Add to job' : `Add ${picked.size} to job`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
