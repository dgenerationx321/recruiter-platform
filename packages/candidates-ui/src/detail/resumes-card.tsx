'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, formatIstDateTime, relativeTime } from '@recruit/auth-ui';
import type { CandidateDocumentItem, ParseStatus } from '@recruit/contracts';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, toast } from '@recruit/ui';
import { Download, FileText, Loader2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { formatBytes } from '../lib/format';

const STATUS: Record<ParseStatus, { label: string; tone: 'neutral' | 'success' | 'danger' }> = {
  queued: { label: 'Reading…', tone: 'neutral' },
  parsed: { label: 'Read', tone: 'success' },
  failed: { label: 'Not read', tone: 'danger' },
  rejected: { label: 'Blocked', tone: 'danger' },
};

/**
 * The candidate's resumes, newest (primary) first. Uploading here fills the profile's empty
 * fields once the worker has read the file; downloads open a short-lived signed link.
 */
export function ResumesCard({
  candidateId,
  documents,
  canUpload,
  onUploaded,
}: {
  candidateId: string;
  documents: CandidateDocumentItem[];
  canUpload: boolean;
  onUploaded: () => void;
}) {
  const api = useApiClient();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  async function upload(file: File) {
    setUploading(true);
    try {
      await api.internal.candidates.uploadResume(candidateId, file);
      toast.success('Resume uploaded. Empty profile fields fill in once it has been read.');
      onUploaded();
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = '';
    }
  }

  async function download(doc: CandidateDocumentItem) {
    setDownloading(doc.id);
    try {
      const link = await api.internal.candidates.downloadResume(candidateId, doc.id);
      window.location.assign(link.url);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setDownloading(null);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Resumes</CardTitle>
        {canUpload ? (
          <>
            <input
              ref={input}
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
              }}
            />
            <Button
              size="sm"
              variant="outline"
              loading={uploading}
              onClick={() => input.current?.click()}
            >
              <Upload aria-hidden /> Upload
            </Button>
          </>
        ) : null}
      </CardHeader>
      <CardContent className="pt-3">
        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No resume yet.{canUpload ? ' PDF, DOC or DOCX up to 5 MB.' : ''}
          </p>
        ) : (
          <ul className="grid gap-2">
            {documents.map((doc) => {
              const status = STATUS[doc.parseStatus];
              return (
                <li key={doc.id} className="grid gap-1.5 rounded-lg border p-3">
                  <div className="flex items-start gap-2.5">
                    <FileText
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold" title={doc.fileName}>
                        {doc.fileName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(doc.size)} ·{' '}
                        <time dateTime={doc.uploadedAt} title={formatIstDateTime(doc.uploadedAt)}>
                          {relativeTime(doc.uploadedAt)}
                        </time>
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-9"
                      disabled={!doc.downloadable}
                      loading={downloading === doc.id}
                      onClick={() => void download(doc)}
                      aria-label={`Download ${doc.fileName}`}
                      title={doc.downloadable ? 'Download' : 'Waiting for the virus check'}
                    >
                      <Download aria-hidden />
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {doc.isPrimary ? <Badge tone="brand">Primary</Badge> : null}
                    <Badge tone={status.tone}>
                      {doc.parseStatus === 'queued' ? (
                        <Loader2 className="size-3 animate-spin" aria-hidden />
                      ) : null}
                      {status.label}
                    </Badge>
                  </div>
                  {doc.parseError ? (
                    <p className="text-xs text-muted-foreground">{doc.parseError}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
