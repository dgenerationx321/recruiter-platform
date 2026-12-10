'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import {
  JOB_ALERT_FREQUENCIES,
  JobAlertRequestSchema,
  type JobAlertFrequency,
  WORK_MODE_LABEL,
  WORK_MODES,
  type WorkMode,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Bookmark, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { JobCard } from '../../../../components/jobs/job-card';

const FREQUENCY_LABEL: Record<JobAlertFrequency, string> = { daily: 'Daily', weekly: 'Weekly' };

/** FR-CAN-17, FR-CAN-10: saved jobs, recommendations and job alerts in one place. */
export default function SavedPage() {
  const api = useApiClient();
  const saved = useQuery({
    queryKey: ['candidate', 'saved-jobs'],
    queryFn: () => api.candidate.jobs.saved(),
  });
  const recommended = useQuery({
    queryKey: ['candidate', 'recommended-jobs'],
    queryFn: () => api.candidate.jobs.recommended(),
  });

  return (
    <div className="grid gap-8">
      <PageHeading
        title="Saved jobs and alerts"
        description="Jobs you kept for later, jobs that fit your profile, and searches we watch for you."
      />

      <section className="grid gap-3" aria-labelledby="saved-title">
        <h2 id="saved-title" className="flex items-center gap-2 text-lg font-semibold">
          <Bookmark className="size-5 text-muted-foreground" aria-hidden /> Saved jobs
        </h2>
        {saved.isPending ? (
          <Skeleton className="h-32" />
        ) : saved.isError ? (
          <Alert tone="error" title="Saved jobs could not be loaded">
            {describeError(saved.error)}
          </Alert>
        ) : saved.data.length === 0 ? (
          <p className="rounded-2xl border border-dashed bg-card p-6 text-sm text-muted-foreground">
            Nothing saved yet. Use <strong>Save</strong> on any job to keep it here.{' '}
            <Link href="/jobs" className="text-primary hover:underline">
              Browse jobs
            </Link>
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {saved.data.map((job) => (
              <li key={job.id}>
                <JobCard job={job} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3" aria-labelledby="rec-title">
        <h2 id="rec-title" className="flex items-center gap-2 text-lg font-semibold">
          <Sparkles className="size-5 text-muted-foreground" aria-hidden /> Recommended for you
        </h2>
        {recommended.isPending ? (
          <Skeleton className="h-32" />
        ) : recommended.isError ? (
          <Alert tone="error" title="Recommendations could not be loaded">
            {describeError(recommended.error)}
          </Alert>
        ) : recommended.data.length === 0 ? (
          <p className="rounded-2xl border border-dashed bg-card p-6 text-sm text-muted-foreground">
            Add your skills and location to your{' '}
            <Link href="/account/profile/edit" className="text-primary hover:underline">
              profile
            </Link>{' '}
            and we will suggest jobs that fit.
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {recommended.data.map((job) => (
              <li key={job.id}>
                <JobCard job={job} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <JobAlerts />
    </div>
  );
}

function JobAlerts() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const alerts = useQuery({
    queryKey: ['candidate', 'job-alerts'],
    queryFn: () => api.candidate.jobs.alerts(),
  });
  const [q, setQ] = useState('');
  const [location, setLocation] = useState('');
  const [modes, setModes] = useState<WorkMode[]>([]);
  const [frequency, setFrequency] = useState<JobAlertFrequency>('weekly');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    const parsed = JobAlertRequestSchema.safeParse({
      criteria: { q, location, workMode: modes },
      frequency,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the alert');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      queryClient.setQueryData(
        ['candidate', 'job-alerts'],
        await api.candidate.jobs.createAlert(parsed.data),
      );
      setQ('');
      setLocation('');
      setModes([]);
      toast.success('Alert created');
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      queryClient.setQueryData(
        ['candidate', 'job-alerts'],
        await api.candidate.jobs.deleteAlert(id),
      );
      toast.success('Alert deleted');
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="size-5 text-muted-foreground" aria-hidden /> Job alerts
        </CardTitle>
        <CardDescription>
          We email you new jobs that match, daily or weekly. Up to five alerts.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        {alerts.isPending ? (
          <Skeleton className="h-16" />
        ) : alerts.isError ? (
          <p className="text-sm text-destructive">{describeError(alerts.error)}</p>
        ) : alerts.data.length > 0 ? (
          <ul className="grid gap-2">
            {alerts.data.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"
              >
                <span className="grid min-w-0">
                  <span className="truncate font-medium">{a.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {FREQUENCY_LABEL[a.frequency]}
                    {a.lastSentAt ? ` · checked ${relativeTime(a.lastSentAt)}` : ''}
                  </span>
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Delete alert: ${a.label}`}
                  onClick={() => void remove(a.id)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="grid gap-4 rounded-xl border bg-subtle p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="alert-q">Keywords</FieldLabel>
              <Input
                id="alert-q"
                value={q}
                placeholder="e.g. Java developer"
                onChange={(e) => setQ(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="alert-location">Location</FieldLabel>
              <Input
                id="alert-location"
                value={location}
                placeholder="e.g. Pune"
                onChange={(e) => setLocation(e.target.value)}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <fieldset className="flex flex-wrap gap-3">
              <legend className="mb-1 text-sm font-medium">Work mode</legend>
              {WORK_MODES.map((m) => (
                <label key={m} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={modes.includes(m)}
                    onCheckedChange={(v) =>
                      setModes((cur) => (v === true ? [...cur, m] : cur.filter((x) => x !== m)))
                    }
                  />
                  {WORK_MODE_LABEL[m]}
                </label>
              ))}
            </fieldset>
            <Field className="w-36">
              <FieldLabel htmlFor="alert-frequency">How often</FieldLabel>
              <Select
                id="alert-frequency"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as JobAlertFrequency)}
              >
                {JOB_ALERT_FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABEL[f]}
                  </option>
                ))}
              </Select>
            </Field>
            <Button loading={busy} onClick={() => void create()}>
              Create alert
            </Button>
          </div>
          <FieldError>{error}</FieldError>
        </div>
      </CardContent>
    </Card>
  );
}
