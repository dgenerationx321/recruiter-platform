'use client';

import { describeError, formatIstDateTime, relativeTime } from '@recruit/auth-ui';
import type { CandidateDocumentItem, FileDownload, ParseStatus } from '@recruit/contracts';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, toast } from '@recruit/ui';
import { Download, FileText, Loader2, Upload } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { formatBytes } from '../lib/format';

const STATUS: Record<ParseStatus, { label: string; tone: 'neutral' | 'success' | 'danger' }> = {
  queued: { label: 'Reading…', tone: 'neutral' },
  parsed: { label: 'Read', tone: 'success' },
  failed: { label: 'Not read', tone: 'danger' },
  rejected: { label: 'Blocked', tone: 'danger' },
};

/**
 * A candidate's resumes, newest (primary) first, for our team and for the candidate. Downloads
 * open a short-lived signed link. The caller supplies the API calls and what to say after an
 * upload, since our team's uploads fill the profile and the candidate's wait for review.
 */
export function ResumesCard({
  documents,
  upload: send,
  download: link,
  uploadedMessage,
  onUploaded,
  renderAction,
  title = 'Resumes',
}: {
  documents: CandidateDocumentItem[];
  /** Omitted when the viewer cannot upload. */
  upload?: (file: File) => Promise<unknown>;
  download: (documentId: string) => Promise<FileDownload>;
  uploadedMessage: string;
  onUploaded: () => void;
  /** An extra action under a document, e.g. "Review details". */
  renderAction?: (doc: CandidateDocumentItem) => ReactNode;
  title?: string;
}) {
  const canUpload = Boolean(send);
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  async function upload(file: File) {
    setUploading(true);
    try {
      await send?.(file);
      toast.success(uploadedMessage);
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
      const { url } = await link(doc.id);
      window.location.assign(url);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setDownloading(null);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{title}</CardTitle>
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
                  {renderAction?.(doc)}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
