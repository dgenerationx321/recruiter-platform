'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { type ExportJobItem, exportProgress } from '@recruit/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { describeError } from '../lib/errors';
import { relativeTime } from '../lib/format';

const LIST_KEY = ['me', 'exports'];
const POLL_MS = 1_500;

const done = (job: ExportJobItem | undefined) =>
  job?.status === 'completed' || job?.status === 'failed';

/** Opens a finished export; each download is logged by the API. */
function useDownload() {
  const api = useApiClient();
  return async (id: string) => {
    try {
      const { url } = await api.exports.download(id);
      window.location.assign(url);
    } catch (e) {
      toast.error(describeError(e));
    }
  };
}

/**
 * FR-PLT-07: asks for a spreadsheet of what the page shows, follows the background job, and
 * turns into a download button when the file is ready.
 */
export function ExportButton({
  start,
  label = 'Export to Excel',
  disabled,
  size = 'sm',
}: {
  start: () => Promise<ExportJobItem>;
  label?: string;
  disabled?: boolean;
  size?: 'sm' | 'default';
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const download = useDownload();
  const [jobId, setJobId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const job = useQuery({
    queryKey: ['me', 'exports', jobId],
    queryFn: () => api.exports.get(jobId ?? ''),
    enabled: jobId !== null,
    refetchInterval: (q) => (done(q.state.data) ? false : POLL_MS),
  });

  async function begin() {
    setStarting(true);
    try {
      const started = await start();
      queryClient.setQueryData(['me', 'exports', started.id], started);
      setJobId(started.id);
      void queryClient.invalidateQueries({ queryKey: LIST_KEY, exact: true });
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setStarting(false);
    }
  }

  const current = job.data;
  if (current?.status === 'completed' && current.downloadable) {
    return (
      <span className="inline-flex items-center gap-1">
        <Button size={size} onClick={() => void download(current.id)}>
          <Download aria-hidden /> Download ({current.processedRows} rows)
        </Button>
        <Button size={size} variant="ghost" onClick={() => setJobId(null)}>
          New export
        </Button>
      </span>
    );
  }
  if (current?.status === 'failed') {
    return (
      <Button size={size} variant="outline" onClick={() => void begin()} loading={starting}>
        Export failed. Try again
      </Button>
    );
  }
  if (current) {
    const pct = exportProgress(current);
    return (
      <Button size={size} variant="outline" loading aria-live="polite">
        Preparing file{pct !== null ? ` ${pct}%` : '…'}
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      variant="outline"
      loading={starting}
      disabled={disabled}
      onClick={() => void begin()}
    >
      <FileSpreadsheet aria-hidden /> {label}
    </Button>
  );
}

const STATUS_LABEL: Record<ExportJobItem['status'], string> = {
  queued: 'Waiting',
  running: 'Preparing',
  completed: 'Ready',
  failed: 'Failed',
};

/** Your last exports, so a file is not lost when you leave the page that asked for it. */
export function ExportsCard() {
  const api = useApiClient();
  const download = useDownload();
  const list = useQuery({
    queryKey: LIST_KEY,
    queryFn: () => api.exports.list(),
    refetchInterval: (q) => (q.state.data?.items.some((i) => !done(i)) ? POLL_MS * 2 : false),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your exports</CardTitle>
        <CardDescription>
          Spreadsheets you asked for. Each file can be downloaded for 7 days.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {list.isPending ? (
          <Skeleton className="h-20" aria-busy aria-label="Loading exports" />
        ) : list.isError ? (
          <p className="text-sm text-destructive">{describeError(list.error)}</p>
        ) : list.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing yet. Use “Export to Excel” on a list to make one.
          </p>
        ) : (
          <ul className="grid divide-y">
            {list.data.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <div className="mr-auto grid min-w-0">
                  <span className="truncate font-medium">{item.label}</span>
                  <span className="text-muted-foreground">
                    {relativeTime(item.createdAt)}
                    {item.status === 'completed' ? ` · ${item.processedRows} rows` : ''}
                    {item.error ? ` · ${item.error}` : ''}
                  </span>
                </div>
                <Badge
                  tone={
                    item.status === 'completed'
                      ? 'success'
                      : item.status === 'failed'
                        ? 'danger'
                        : 'neutral'
                  }
                >
                  {item.status === 'completed' && !item.downloadable
                    ? 'Expired'
                    : STATUS_LABEL[item.status]}
                </Badge>
                {item.downloadable ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void download(item.id)}
                    aria-label={`Download ${item.label}`}
                  >
                    <Download aria-hidden /> Download
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
