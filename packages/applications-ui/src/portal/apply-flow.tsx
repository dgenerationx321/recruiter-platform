'use client';

import { ApiError } from '@recruit/auth-client';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { formatExpMonths } from '@recruit/candidates-ui';
import type { MyApplication, PublicJobDetail, PublicScreeningQuestion } from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Skeleton,
  Textarea,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CircleCheck, FileText } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { MY_APPLICATIONS_KEY } from '../lib/keys';

/**
 * FR-CAN-06: apply with the saved profile. Shows who is applying, asks the job's questions,
 * and sends it in one step. Already applied? It says so instead of offering a second try.
 */
export function ApplyFlow({ slug }: { slug: string }) {
  const api = useApiClient();
  const job = useQuery({ queryKey: ['public-job', slug], queryFn: () => api.public.job(slug) });
  const profile = useQuery({
    queryKey: ['candidate-portal', 'profile'],
    queryFn: () => api.candidate.profile.get(),
  });
  const mine = useQuery({
    queryKey: MY_APPLICATIONS_KEY,
    queryFn: () => api.candidate.applications.list(),
  });
  const [sent, setSent] = useState<MyApplication | null>(null);

  if (job.isPending || profile.isPending || mine.isPending) {
    return (
      <div className="grid gap-6" aria-busy aria-label="Loading">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-32" />
        <Skeleton className="h-56" />
      </div>
    );
  }
  if (job.isError) {
    const gone = job.error instanceof ApiError && job.error.status === 404;
    return (
      <Alert
        tone={gone ? 'info' : 'error'}
        title={gone ? 'This job is no longer open' : 'The job could not be loaded'}
      >
        {gone ? (
          <Link href="/jobs" className="font-semibold underline underline-offset-2">
            Browse open jobs
          </Link>
        ) : (
          describeError(job.error)
        )}
      </Alert>
    );
  }
  if (profile.isError || mine.isError) {
    return (
      <Alert tone="error" title="Your profile could not be loaded">
        {describeError(profile.error ?? mine.error)}
      </Alert>
    );
  }

  const j = job.data;
  const p = profile.data;
  const existing = sent ?? mine.data.find((a) => a.job.id === j.id);
  const resume = p.documents.find((d) => d.isPrimary);
  const missing = [...(p.fullName ? [] : ['your name']), ...(resume ? [] : ['a resume'])];

  return (
    <div className="grid gap-6">
      <Link
        href={`/jobs/${j.slug}`}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to the job
      </Link>
      <header className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-balance">
          {existing && !sent ? j.title : `Apply: ${j.title}`}
        </h1>
        <p className="text-[15px] text-muted-foreground">{j.company ?? 'Confidential company'}</p>
      </header>

      {existing ? (
        <Done application={existing} justSent={Boolean(sent)} />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">You are applying as</CardTitle>
              <CardDescription>
                Employers see your profile and resume as they are now.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 pt-3">
              <div className="grid gap-0.5">
                <p className="font-semibold">{p.fullName ?? 'Name not added'}</p>
                <p className="text-sm text-muted-foreground">
                  {[
                    p.headline ?? p.currentTitle,
                    p.totalExpMonths !== null ? formatExpMonths(p.totalExpMonths) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Add a headline so recruiters know what you do'}
                </p>
              </div>
              <p className="flex items-center gap-2 text-sm">
                <FileText className="size-4 text-muted-foreground" aria-hidden />
                {resume ? resume.fileName : 'No resume yet'}
              </p>
              <Link
                href="/account/profile/edit"
                className="w-fit text-sm font-semibold text-primary underline-offset-2 hover:underline"
              >
                Update your profile
              </Link>
            </CardContent>
          </Card>

          {missing.length > 0 ? (
            <Alert tone="warning" title={`Add ${missing.join(' and ')} first`}>
              Recruiters need these to consider you.{' '}
              <Link href="/account" className="font-semibold underline underline-offset-2">
                Go to your profile
              </Link>
            </Alert>
          ) : null}

          <ApplyForm job={j} disabled={missing.length > 0} onSent={setSent} />
        </>
      )}
    </div>
  );
}

function Done({ application, justSent }: { application: MyApplication; justSent: boolean }) {
  return (
    <section
      aria-live="polite"
      className="grid justify-items-start gap-3 rounded-2xl border border-success/25 bg-success-soft/50 p-6"
    >
      <CircleCheck className="size-6 text-success" aria-hidden />
      <h2 className="text-lg font-semibold">
        {justSent ? 'Application sent' : 'You have already applied'}
      </h2>
      <p className="text-[15px] text-muted-foreground">
        {justSent
          ? 'A recruiter reviews your profile next. You can follow every step on your applications page.'
          : `Applied on ${new Date(application.appliedAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              timeZone: 'Asia/Kolkata',
            })}. Status: ${application.label}.`}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/account/applications">Track your applications</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/jobs">Find more jobs</Link>
        </Button>
      </div>
    </section>
  );
}

function ApplyForm({
  job,
  disabled,
  onSent,
}: {
  job: PublicJobDetail;
  disabled: boolean;
  onSent: (application: MyApplication) => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const missing = Object.fromEntries(
      job.questions
        .filter((q) => q.isRequired && !answers[q.id]?.trim())
        .map((q) => [q.id, 'Answer this question']),
    );
    setErrors(missing);
    setFormError(null);
    if (Object.keys(missing).length > 0) {
      document.getElementById(`question-${Object.keys(missing)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const sent = await api.candidate.applications.apply(job.id, {
        answers: job.questions
          .filter((q) => answers[q.id]?.trim())
          .map((q) => ({ questionId: q.id, answer: answers[q.id]?.trim() ?? '' })),
      });
      void queryClient.invalidateQueries({ queryKey: MY_APPLICATIONS_KEY });
      onSent(sent);
    } catch (error) {
      const issues = error instanceof ApiError ? error.details?.issues : undefined;
      if (Array.isArray(issues)) {
        setErrors(
          Object.fromEntries(
            issues.flatMap((i: unknown) => {
              const issue = i as { path?: unknown; message?: unknown };
              return typeof issue.path === 'string' && typeof issue.message === 'string'
                ? [[issue.path.replace(/^answers\./, ''), issue.message]]
                : [];
            }),
          ),
        );
      }
      if (error instanceof ApiError && error.code === 'APPLICATION_DUPLICATE') {
        void queryClient.invalidateQueries({ queryKey: MY_APPLICATIONS_KEY });
      }
      setFormError(describeError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="grid gap-6">
      {formError ? (
        <Alert tone="error" title="Not sent">
          {formError}
        </Alert>
      ) : null}
      {job.questions.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">A few questions from the employer</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 pt-3">
            {job.questions.map((q, i) => (
              <QuestionField
                key={q.id}
                question={q}
                index={i}
                value={answers[q.id] ?? ''}
                error={errors[q.id]}
                onChange={(value) => {
                  setAnswers((a) => ({ ...a, [q.id]: value }));
                  setErrors((current) => {
                    const next = { ...current };
                    delete next[q.id];
                    return next;
                  });
                }}
              />
            ))}
          </CardContent>
        </Card>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button asChild variant="outline">
          <Link href={`/jobs/${job.slug}`}>Cancel</Link>
        </Button>
        <Button type="submit" size="lg" loading={busy} disabled={disabled}>
          Send application
        </Button>
      </div>
    </form>
  );
}

function QuestionField({
  question: q,
  index,
  value,
  error,
  onChange,
}: {
  question: PublicScreeningQuestion;
  index: number;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  const id = `question-${q.id}`;
  const label = (
    <>
      {index + 1}. {q.prompt}
      {q.isRequired ? null : <span className="font-normal text-muted-foreground"> (optional)</span>}
    </>
  );
  const invalid = error ? true : undefined;
  const describedBy = error ? `${id}-error` : undefined;

  if (q.type === 'yes_no') {
    return (
      <fieldset className="grid gap-2" aria-describedby={describedBy}>
        <legend className="mb-1 text-sm font-semibold">{label}</legend>
        <div className="flex gap-3">
          {(['yes', 'no'] as const).map((v, i) => (
            <label
              key={v}
              className={cn(
                'flex h-11 min-w-24 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors hover:bg-subtle has-focus-visible:outline-2 has-focus-visible:outline-ring',
                value === v && 'border-primary/50 bg-primary-soft/40',
              )}
            >
              <input
                id={i === 0 ? id : undefined}
                type="radio"
                name={id}
                value={v}
                checked={value === v}
                onChange={() => onChange(v)}
                className="size-4 accent-primary"
              />
              {v === 'yes' ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
        <FieldError id={`${id}-error`}>{error}</FieldError>
      </fieldset>
    );
  }

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {q.type === 'choice' ? (
        <Select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        >
          <option value="">Choose one</option>
          {q.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
      ) : q.type === 'number' ? (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="max-w-40"
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
      ) : (
        <Textarea
          id={id}
          rows={3}
          maxLength={2000}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}
