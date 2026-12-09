'use client';

import { ApiError } from '@recruit/auth-client';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import {
  type CandidateProfile,
  defaultPicks,
  hasPicks,
  type ResumeSuggestion,
  SUGGESTION_FIELD_LABEL,
  type SuggestionDiff,
  type SuggestionField,
  suggestionDiff,
  suggestionPatch,
  type SuggestionPicks,
  UpdateCandidateProfileRequestSchema,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  ChoiceRow,
  cn,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { period, years } from '../detail/profile-sections';
import { formatExpMonths, formatLakhs, formatNotice } from '../lib/format';
import { MY_PROFILE_KEY, suggestionKey } from './completeness';

/**
 * FR-CAN-02: the candidate goes through what was read from their resume, side by side with
 * their profile, and keeps what they tick. Nothing is saved until they choose to.
 */
export function ReviewResume({ documentId, basePath }: { documentId: string; basePath: string }) {
  const api = useApiClient();
  const profile = useQuery({
    queryKey: MY_PROFILE_KEY,
    queryFn: () => api.candidate.profile.get(),
  });
  const suggestion = useQuery({
    queryKey: suggestionKey(documentId),
    queryFn: () => api.candidate.profile.suggestion(documentId),
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });

  const back = <BackLink href={basePath} />;
  if (profile.isPending || suggestion.isPending) {
    return (
      <div className="grid gap-6" aria-busy aria-label="Loading resume details">
        {back}
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-72" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (profile.isError || suggestion.isError) {
    const error = profile.error ?? suggestion.error;
    const notReady = error instanceof ApiError && error.code === 'RESUME_NOT_PARSED';
    return (
      <div className="grid gap-6">
        {back}
        <Alert
          tone={notReady ? 'info' : 'error'}
          title={notReady ? 'This resume has not been read yet' : 'The details could not be loaded'}
        >
          {notReady
            ? 'Check back in a minute. If reading failed, fill in your profile by hand.'
            : describeError(error)}
        </Alert>
      </div>
    );
  }
  const doc = profile.data.documents.find((d) => d.id === documentId);

  return (
    <div className="grid gap-6">
      {back}
      <PageHeading
        title="Check the details from your resume"
        description={`Read from ${doc?.fileName ?? 'your resume'}. Tick what should go on your profile; nothing changes until you save.`}
      />
      <ReviewForm
        // A fresh form for a fresh profile version, so the ticks start from what is on file now.
        key={profile.data.version}
        profile={profile.data}
        suggestion={suggestion.data}
        basePath={basePath}
        alreadyReviewed={Boolean(doc?.reviewedAt)}
      />
    </div>
  );
}

function ReviewForm({
  profile,
  suggestion,
  basePath,
  alreadyReviewed,
}: {
  profile: CandidateProfile;
  suggestion: ResumeSuggestion;
  basePath: string;
  alreadyReviewed: boolean;
}) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const diff = suggestionDiff(profile, suggestion);
  const [picks, setPicks] = useState<SuggestionPicks>(() => defaultPicks(diff));
  const [busy, setBusy] = useState<'apply' | 'dismiss' | null>(null);
  const [problem, setProblem] = useState<ReactNode>(null);
  const nothingNew =
    diff.fields.length === 0 &&
    diff.newSkills.length === 0 &&
    diff.experiences === null &&
    diff.educations === null;
  const count =
    picks.fields.length +
    picks.skillIds.length +
    (picks.experiences ? 1 : 0) +
    (picks.educations ? 1 : 0);

  const toggleField = (field: SuggestionField, on: boolean) =>
    setPicks((p) => ({
      ...p,
      fields: on ? [...p.fields, field] : p.fields.filter((f) => f !== field),
    }));
  const toggleSkill = (id: string, on: boolean) =>
    setPicks((p) => ({
      ...p,
      skillIds: on ? [...p.skillIds, id] : p.skillIds.filter((s) => s !== id),
    }));

  async function finish(decision: 'applied' | 'dismissed') {
    setBusy(decision === 'applied' ? 'apply' : 'dismiss');
    setProblem(null);
    try {
      if (decision === 'applied' && hasPicks(picks)) {
        const patch = suggestionPatch(profile, suggestion, picks);
        const checked = UpdateCandidateProfileRequestSchema.safeParse(patch);
        if (!checked.success) {
          setProblem(
            <>
              Some details from the resume cannot be saved as they are:{' '}
              {[...new Set(checked.error.issues.map((i) => i.message))].join('; ')}. Untick them, or
              save the rest and fix these on your profile.
            </>,
          );
          return;
        }
        const saved = await api.candidate.profile.update(patch);
        queryClient.setQueryData(MY_PROFILE_KEY, saved);
      }
      if (!alreadyReviewed) await api.candidate.profile.review(suggestion.documentId, { decision });
      await queryClient.invalidateQueries({ queryKey: MY_PROFILE_KEY });
      toast.success(
        decision === 'applied' && hasPicks(picks)
          ? 'Your profile has been updated'
          : 'Done. Your profile is unchanged.',
      );
      router.push(basePath);
    } catch (e) {
      setProblem(describeError(e));
      // Someone (another tab) saved first: reload so the comparison is against the latest.
      if (e instanceof ApiError && e.status === 409) {
        void queryClient.invalidateQueries({ queryKey: MY_PROFILE_KEY });
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-6">
      {problem ? (
        <Alert tone="error" title="Not saved">
          {problem}
        </Alert>
      ) : null}

      {nothingNew ? (
        <Alert tone="success" title="Your profile already has everything we read">
          There is nothing new to add from this resume.
        </Alert>
      ) : null}

      {diff.fields.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
            <CardDescription>
              Ticked items fill gaps in your profile. Items that would replace something you wrote
              are left for you to choose.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-3">
            <ul className="grid divide-y rounded-lg border">
              {diff.fields.map(({ field, fillsEmpty }) => {
                const id = `suggest-${field}`;
                const on = picks.fields.includes(field);
                return (
                  <li key={field}>
                    <label
                      htmlFor={id}
                      className={cn(
                        'grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 p-3.5 transition-colors hover:bg-subtle',
                        on && 'bg-primary-soft/30',
                      )}
                    >
                      <Checkbox
                        id={id}
                        checked={on}
                        onCheckedChange={(v) => toggleField(field, v === true)}
                        className="mt-0.5"
                      />
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">
                          {SUGGESTION_FIELD_LABEL[field]}
                        </span>
                        {fillsEmpty ? null : <Badge tone="accent">Replaces yours</Badge>}
                      </span>
                      <span className="col-start-2 grid gap-1 text-sm sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start sm:gap-3">
                        <Value label="On your profile" muted>
                          {show(profile, field) ?? 'Not added'}
                        </Value>
                        <ArrowRight
                          className="hidden size-4 self-center text-muted-foreground sm:block"
                          aria-hidden
                        />
                        <Value label="From your resume">{show(suggestion, field)}</Value>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {diff.newSkills.length > 0 || diff.unmatchedSkills.length > 0 ? (
        <SkillsCard diff={diff} picked={picks.skillIds} onToggle={toggleSkill} />
      ) : null}

      {diff.experiences ? (
        <ListCard
          title="Work history"
          id="suggest-experiences"
          checked={picks.experiences}
          onChange={(on) => setPicks((p) => ({ ...p, experiences: on }))}
          label={`Use the ${plural(diff.experiences.count, 'job')} from your resume`}
          description={
            diff.experiences.replacesCount > 0
              ? `Replaces the ${plural(diff.experiences.replacesCount, 'job')} on your profile.`
              : 'Your profile has no work history yet.'
          }
          items={suggestion.experiences.map((e) => ({
            title: e.title,
            detail: [e.company, period(e.startMonth, e.endMonth, e.isCurrent)]
              .filter(Boolean)
              .join(' · '),
          }))}
        />
      ) : null}

      {diff.educations ? (
        <ListCard
          title="Education"
          id="suggest-educations"
          checked={picks.educations}
          onChange={(on) => setPicks((p) => ({ ...p, educations: on }))}
          label={`Use the ${plural(diff.educations.count, 'entry', 'entries')} from your resume`}
          description={
            diff.educations.replacesCount > 0
              ? `Replaces the ${plural(diff.educations.replacesCount, 'entry', 'entries')} on your profile.`
              : 'Your profile has no education yet.'
          }
          items={suggestion.educations.map((e) => ({
            title: [e.degree, e.specialization].filter(Boolean).join(', '),
            detail: [e.institution, years(e)].filter(Boolean).join(' · '),
          }))}
        />
      ) : null}

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:flex-row sm:items-center sm:rounded-xl sm:border sm:px-4">
        <Button variant="ghost" asChild className="sm:mr-auto">
          <Link href={basePath}>Decide later</Link>
        </Button>
        {nothingNew ? (
          <Button loading={busy === 'apply'} onClick={() => void finish('applied')}>
            <Check aria-hidden /> Done
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              loading={busy === 'dismiss'}
              disabled={busy !== null}
              onClick={() => void finish('dismissed')}
            >
              Don&apos;t use these
            </Button>
            <Button
              loading={busy === 'apply'}
              disabled={busy !== null || count === 0}
              onClick={() => void finish('applied')}
            >
              {count === 0 ? 'Nothing ticked' : `Add ${plural(count, 'item')} to profile`}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function SkillsCard({
  diff,
  picked,
  onToggle,
}: {
  diff: SuggestionDiff;
  picked: string[];
  onToggle: (id: string, on: boolean) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Skills</CardTitle>
        <CardDescription>New skills are added to the ones you already have.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 pt-3">
        {diff.newSkills.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Skills from your resume">
            {diff.newSkills.map((s) => {
              const on = picked.includes(s.id);
              const id = `suggest-skill-${s.id}`;
              return (
                <li key={s.id}>
                  <label
                    htmlFor={id}
                    className={cn(
                      'inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-subtle',
                      on && 'border-primary/50 bg-primary-soft/40',
                    )}
                  >
                    <Checkbox
                      id={id}
                      checked={on}
                      onCheckedChange={(v) => onToggle(s.id, v === true)}
                    />
                    {s.name}
                    {s.years !== null ? (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {s.years} yr{s.years === 1 ? '' : 's'}
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}
        {diff.unmatchedSkills.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            Also mentioned, but not in our skills list: {diff.unmatchedSkills.join(', ')}. Add a
            similar skill when you edit your profile.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ListCard({
  title,
  id,
  checked,
  onChange,
  label,
  description,
  items,
}: {
  title: string;
  id: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  label: string;
  description: string;
  items: { title: string; detail: string }[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 pt-3">
        <ChoiceRow
          id={id}
          label={label}
          description={description}
          checked={checked}
          onCheckedChange={onChange}
        />
        <ul className="grid gap-2 pl-1">
          {items.map((item, i) => (
            <li key={i} className="grid gap-0.5 border-l-2 pl-3">
              <p className="text-sm font-semibold">{item.title}</p>
              {item.detail ? <p className="text-xs text-muted-foreground">{item.detail}</p> : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Value({
  label,
  muted,
  children,
}: {
  label: string;
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <span className="grid min-w-0 gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          'line-clamp-3 break-words whitespace-pre-line',
          muted ? 'text-muted-foreground' : 'font-medium',
        )}
      >
        {children}
      </span>
    </span>
  );
}

/** A detail as shown to the candidate, or null when there is none. */
function show(
  source: Pick<CandidateProfile, SuggestionField>,
  field: SuggestionField,
): string | null {
  switch (field) {
    case 'totalExpMonths':
      return source.totalExpMonths === null ? null : formatExpMonths(source.totalExpMonths);
    case 'noticeDays':
      return source.noticeDays === null ? null : formatNotice(source.noticeDays);
    case 'currentCtcPaise':
    case 'expectedCtcPaise': {
      const paise = source[field];
      return paise === null ? null : `${formatLakhs(paise)} per year`;
    }
    case 'currentLocation':
      return source.currentLocation?.name ?? null;
    case 'dob':
      return source.dob
        ? new Date(`${source.dob}T00:00:00Z`).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            timeZone: 'UTC',
          })
        : null;
    case 'fullName':
    case 'headline':
    case 'currentTitle':
    case 'currentCompany':
    case 'summary': {
      const text = source[field];
      return text?.trim() ? text : null;
    }
  }
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden /> Your profile
    </Link>
  );
}
