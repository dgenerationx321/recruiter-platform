'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { formatExpMonths, formatNotice } from '@recruit/candidates-ui';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { pipelineKey } from '../lib/keys';

/**
 * FR-REC-06: the best candidates in the database for this job, with why each ranks. Pick and
 * add them to the pipeline in one step.
 */
export function MatchesDialog({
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
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ['matches', jobId],
    queryFn: () => api.internal.applications.matches(jobId),
    enabled: open,
    staleTime: 60_000,
  });

  async function add() {
    setBusy(true);
    try {
      const res = await api.internal.applications.tag(jobId, { candidateIds: [...picked] });
      toast.success(
        res.created.length === 1
          ? 'Added to the pipeline'
          : `${res.created.length} added to the pipeline`,
      );
      setPicked(new Set());
      void queryClient.invalidateQueries({ queryKey: pipelineKey(jobId) });
      void queryClient.invalidateQueries({ queryKey: ['matches', jobId] });
      onOpenChange(false);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <DialogHeader
          title="Best matches in your database"
          description="Ranked by must-have skills, experience, location and how closely their profile reads like the job."
        />
        <DialogBody className="grid gap-3">
          {query.isPending ? (
            <div className="grid gap-2" aria-busy aria-label="Finding matches">
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </div>
          ) : query.isError ? (
            <Alert tone="error" title="Matches could not be loaded">
              {describeError(query.error)}
            </Alert>
          ) : query.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No new candidates in the database fit this job yet.
            </p>
          ) : (
            <ul className="grid gap-2">
              {query.data.map((m) => {
                const c = m.candidate;
                const on = picked.has(c.id);
                return (
                  <li key={c.id}>
                    <label
                      htmlFor={`match-${c.id}`}
                      className={`grid cursor-pointer grid-cols-[auto_1fr_auto] items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-subtle ${on ? 'border-primary/50 bg-primary-soft/40' : ''}`}
                    >
                      <Checkbox
                        id={`match-${c.id}`}
                        checked={on}
                        onCheckedChange={(v) =>
                          setPicked((cur) => {
                            const next = new Set(cur);
                            if (v === true) next.add(c.id);
                            else next.delete(c.id);
                            return next;
                          })
                        }
                        className="mt-1"
                      />
                      <span className="grid min-w-0 gap-1 text-sm">
                        <span className="font-semibold">{c.fullName ?? 'Candidate'}</span>
                        <span className="truncate text-muted-foreground">
                          {[
                            c.currentTitle,
                            formatExpMonths(c.totalExpMonths),
                            c.location,
                            c.noticeDays !== null ? `notice ${formatNotice(c.noticeDays)}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <ul className="grid gap-0.5 text-xs">
                          {m.reasons.map((r) => (
                            <li key={r}>✓ {r}</li>
                          ))}
                          {m.missing.length > 0 ? (
                            <li className="text-muted-foreground">
                              Missing: {m.missing.join(', ')}
                            </li>
                          ) : null}
                        </ul>
                      </span>
                      <span className="grid justify-items-end gap-1">
                        <Badge
                          tone={m.score >= 75 ? 'success' : m.score >= 55 ? 'brand' : 'neutral'}
                        >
                          {m.score}% match
                        </Badge>
                        <span
                          className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"
                          aria-hidden
                        >
                          <span
                            className="block h-full rounded-r-[4px] bg-primary"
                            style={{ width: `${m.score}%` }}
                          />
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
            Close
          </Button>
          <Button loading={busy} disabled={picked.size === 0} onClick={() => void add()}>
            Add {picked.size > 0 ? picked.size : ''} to pipeline
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
