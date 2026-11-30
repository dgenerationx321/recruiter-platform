import type { ImportCounts, ImportStatus } from '@recruit/contracts';
import { Badge } from '@recruit/ui';
import { Loader2 } from 'lucide-react';

const STATUS: Record<
  ImportStatus,
  { label: string; tone: 'neutral' | 'brand' | 'success' | 'danger' }
> = {
  queued: { label: 'Waiting', tone: 'neutral' },
  running: { label: 'Importing', tone: 'brand' },
  completed: { label: 'Done', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
};

export function ImportStatusBadge({ status }: { status: ImportStatus }) {
  const s = STATUS[status];
  return (
    <Badge tone={s.tone}>
      {status === 'running' || status === 'queued' ? (
        <Loader2 className="size-3 animate-spin" aria-hidden />
      ) : null}
      {s.label}
    </Badge>
  );
}

export const isActive = (status: ImportStatus) => status === 'queued' || status === 'running';

/**
 * Progress as one stacked bar: added, duplicates, problems and skipped, in proportion to the
 * rows found. Colour is backed by the legend's numbers, never the only signal.
 */
export function ImportProgress({
  counts,
  compact = false,
}: {
  counts: ImportCounts;
  compact?: boolean;
}) {
  const total = counts.total ?? 0;
  const parts = [
    { key: 'created', value: counts.created, className: 'bg-success' },
    { key: 'duplicate', value: counts.duplicate, className: 'bg-accent' },
    { key: 'failed', value: counts.failed, className: 'bg-destructive' },
    { key: 'skipped', value: counts.skipped, className: 'bg-muted-foreground/40' },
  ];
  const pct = total > 0 ? Math.round((counts.processed / total) * 100) : 0;
  return (
    <div className="grid gap-1.5">
      <div
        role="progressbar"
        aria-label="Import progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className={`flex w-full overflow-hidden rounded-full bg-muted ${compact ? 'h-1.5' : 'h-2.5'}`}
      >
        {total > 0
          ? parts.map((p) =>
              p.value > 0 ? (
                <span
                  key={p.key}
                  className={`${p.className} transition-[width] duration-500`}
                  style={{ width: `${(p.value / total) * 100}%` }}
                />
              ) : null,
            )
          : null}
      </div>
      {!compact ? (
        <p className="text-xs text-muted-foreground tabular-nums">
          {counts.total === null
            ? 'Reading the file…'
            : `${counts.processed.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} done (${pct}%)`}
        </p>
      ) : null}
    </div>
  );
}
