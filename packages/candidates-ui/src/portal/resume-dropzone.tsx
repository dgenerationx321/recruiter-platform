'use client';

import { describeError } from '@recruit/auth-ui';
import { CANDIDATE_LIMITS, RESUME_MIME_TYPES } from '@recruit/contracts';
import { Button, cn, toast } from '@recruit/ui';
import { FileUp } from 'lucide-react';
import { useId, useRef, useState } from 'react';

const ACCEPT = [
  ...Object.keys(RESUME_MIME_TYPES).map((ext) => `.${ext}`),
  ...Object.values(RESUME_MIME_TYPES),
].join(',');

/** Checked again by the API; this only saves an upload that would be refused. */
function problem(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!(ext in RESUME_MIME_TYPES)) return 'Upload a PDF, DOC or DOCX file.';
  if (file.size > CANDIDATE_LIMITS.resumeBytes) return 'The file is larger than 5 MB.';
  if (file.size === 0) return 'The file is empty.';
  return null;
}

/** The first step on an empty profile: drop or pick a resume and we read it. */
export function ResumeDropzone({
  upload,
  onUploaded,
}: {
  upload: (file: File) => Promise<unknown>;
  onUploaded: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send(file: File) {
    const issue = problem(file);
    if (issue) {
      toast.error(issue);
      return;
    }
    setBusy(true);
    try {
      await upload(file);
      toast.success('Resume uploaded. We are reading it now.');
      onUploaded();
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files[0];
        if (file) void send(file);
      }}
      className={cn(
        'grid justify-items-center gap-4 rounded-2xl border-2 border-dashed bg-card px-6 py-10 text-center transition-colors sm:py-12',
        over ? 'border-primary bg-primary-soft/40' : 'border-border',
      )}
    >
      <span
        aria-hidden
        className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground"
      >
        <FileUp className="size-5" />
      </span>
      <div className="grid max-w-md gap-1.5">
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          Start with your resume
        </h2>
        <p className="text-sm text-muted-foreground">
          We read it and suggest your experience, skills and education. You check everything before
          it goes on your profile.
        </p>
      </div>
      <input
        ref={input}
        id={`${id}-file`}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        aria-label="Resume file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void send(file);
        }}
      />
      <Button loading={busy} onClick={() => input.current?.click()}>
        Upload resume
      </Button>
      <p className="text-xs text-muted-foreground">
        PDF, DOC or DOCX, up to 5 MB. Or drop the file here.
      </p>
    </section>
  );
}
