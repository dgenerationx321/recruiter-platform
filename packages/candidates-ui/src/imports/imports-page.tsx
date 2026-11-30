'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import { IMPORT_KIND_LABEL, IMPORT_LIMITS, type ImportJobItem } from '@recruit/contracts';
import { Alert, Button, cn, EmptyState, Skeleton, toast } from '@recruit/ui';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronRight,
  FileArchive,
  FileSpreadsheet,
  FileUp,
  Inbox,
  Loader2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type DragEvent, useRef, useState } from 'react';
import { IMPORTS_KEY } from '../lib/format';
import { ImportProgress, ImportStatusBadge, isActive } from './import-status';

const MB = 1024 * 1024;

/** Checks the file in the browser first, so a wrong pick is explained before uploading. */
function problemWith(file: File): string | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.zip')) {
    return file.size > IMPORT_LIMITS.zipBytes
      ? `The zip is larger than ${IMPORT_LIMITS.zipBytes / MB} MB. Split it into smaller zips.`
      : null;
  }
  if (name.endsWith('.xlsx')) {
    return file.size > IMPORT_LIMITS.spreadsheetBytes
      ? `The sheet is larger than ${IMPORT_LIMITS.spreadsheetBytes / MB} MB.`
      : null;
  }
  if (name.endsWith('.xls') || name.endsWith('.csv')) {
    return 'Save the sheet as .xlsx (Excel Workbook) and upload it again.';
  }
  return 'Upload a .zip of resumes or an .xlsx sheet.';
}

/** FR-REC-07 bulk import: upload a zip of resumes or the Excel template, then follow progress. */
export function ImportsPage({ basePath }: { basePath: string }) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const imports = useInfiniteQuery({
    queryKey: [...IMPORTS_KEY, 'list'],
    queryFn: ({ pageParam }) =>
      api.internal.imports.list({ ...(pageParam ? { cursor: pageParam } : {}), limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Keep running imports moving on this page too.
    refetchInterval: (q) =>
      q.state.data?.pages.some((p) => p.items.some((i) => isActive(i.status))) ? 3_000 : false,
  });
  const rows: ImportJobItem[] = imports.data?.pages.flatMap((p) => p.items) ?? [];

  async function start(file: File) {
    const found = problemWith(file);
    setProblem(found);
    if (found) return;
    setUploading(file.name);
    try {
      const job = await api.internal.imports.start(file);
      void queryClient.invalidateQueries({ queryKey: IMPORTS_KEY });
      router.push(`${basePath}/imports/${job.id}`);
    } catch (e) {
      setProblem(describeError(e));
      setUploading(null);
    } finally {
      if (input.current) input.current.value = '';
    }
  }

  async function template() {
    setDownloading(true);
    try {
      const blob = await api.internal.imports.template();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'candidate-import-template.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setDownloading(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && !uploading) void start(file);
  }

  return (
    <div className="grid gap-6">
      <Link
        href={basePath}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Candidates
      </Link>
      <PageHeading
        title="Import candidates"
        description="Add many candidates at once. Anyone whose email or phone is already on file is reported, not added twice."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'grid place-items-center gap-3 rounded-xl border-2 border-dashed bg-card px-6 py-10 text-center transition-colors',
            dragging ? 'border-primary bg-primary-soft/40' : 'border-border',
          )}
        >
          {uploading ? (
            <>
              <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
              <p className="font-semibold" role="status">
                Uploading {uploading}…
              </p>
            </>
          ) : (
            <>
              <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
                <FileUp className="size-6" aria-hidden />
              </span>
              <div className="grid gap-1">
                <p className="font-semibold">Drop a file here, or choose one</p>
                <p className="text-sm text-muted-foreground">
                  A .zip of PDF/DOC/DOCX resumes (up to {IMPORT_LIMITS.zipEntries} resumes,{' '}
                  {IMPORT_LIMITS.zipBytes / MB} MB) or our Excel template (up to{' '}
                  {IMPORT_LIMITS.rows.toLocaleString('en-IN')} rows).
                </p>
              </div>
              <input
                ref={input}
                id="import-file"
                type="file"
                accept=".zip,.xlsx,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void start(file);
                }}
              />
              <Button onClick={() => input.current?.click()}>Choose file</Button>
            </>
          )}
          {problem ? (
            <Alert tone="error" className="w-full text-left">
              {problem}
            </Alert>
          ) : null}
        </div>

        <aside className="grid content-start gap-4 rounded-xl border bg-card p-5 text-sm">
          <div className="flex gap-3">
            <FileArchive className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div className="grid gap-1">
              <p className="font-semibold">Zip of resumes</p>
              <p className="text-muted-foreground">
                Each resume is read like a single upload. A resume without an email or phone number
                cannot be added.
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <FileSpreadsheet className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div className="grid gap-1">
              <p className="font-semibold">Excel sheet</p>
              <p className="text-muted-foreground">
                One row per person: name and an email or phone, plus anything else you have.
              </p>
              <Button
                variant="link"
                className="w-fit"
                loading={downloading}
                onClick={() => void template()}
              >
                Download the template
              </Button>
            </div>
          </div>
        </aside>
      </div>

      <section aria-labelledby="import-history" className="grid gap-3">
        <h2 id="import-history" className="text-lg font-semibold">
          Recent imports
        </h2>
        {imports.isPending ? (
          <div className="grid gap-2" aria-hidden>
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
        ) : imports.isError ? (
          <Alert tone="error">{describeError(imports.error)}</Alert>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Inbox />}
            title="No imports yet"
            description="Your team's imports and their reports appear here."
          />
        ) : (
          <ul className="grid gap-2">
            {rows.map((job) => (
              <li key={job.id}>
                <Link
                  href={`${basePath}/imports/${job.id}`}
                  className="group grid gap-3 rounded-xl border bg-card p-4 shadow-card transition-colors hover:border-input sm:grid-cols-[minmax(0,1fr)_14rem_auto] sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {job.kind === 'resumes' ? (
                      <FileArchive
                        className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    ) : (
                      <FileSpreadsheet
                        className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    )}
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold group-hover:underline">
                          {job.fileName}
                        </span>
                        <ImportStatusBadge status={job.status} />
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {IMPORT_KIND_LABEL[job.kind]} · {relativeTime(job.createdAt)}
                        {job.createdBy ? ` · ${job.createdBy.fullName ?? job.createdBy.email}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-1">
                    <ImportProgress counts={job.counts} compact />
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {job.status === 'failed' && job.error
                        ? job.error
                        : `${job.counts.created} added · ${job.counts.duplicate} duplicate${job.counts.duplicate === 1 ? '' : 's'} · ${job.counts.failed + job.counts.skipped} not added`}
                    </p>
                  </div>
                  <ChevronRight
                    className="hidden size-4 text-muted-foreground sm:block"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {imports.hasNextPage ? (
          <Button
            variant="outline"
            className="justify-self-center"
            loading={imports.isFetchingNextPage}
            onClick={() => void imports.fetchNextPage()}
          >
            Load more
          </Button>
        ) : null}
      </section>
    </div>
  );
}
