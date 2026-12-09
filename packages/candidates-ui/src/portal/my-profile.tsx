'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, initials } from '@recruit/auth-ui';
import { type CandidateProfile, WORK_MODE_LABEL } from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, FileCheck2, Loader2, Mail, Pencil, Phone } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ProfileFacts, ProfileSections } from '../detail/profile-sections';
import { ResumesCard } from '../detail/resumes-card';
import { completenessTips, MY_PROFILE_KEY, pendingReview } from './completeness';
import { ResumeDropzone } from './resume-dropzone';
import { VisibilityCard } from './visibility-card';

/** The candidate's own profile (FR-CAN-02, FR-CAN-03, FR-CAN-16). */
export function MyProfile({ basePath }: { basePath: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: MY_PROFILE_KEY,
    queryFn: () => api.candidate.profile.get(),
    // While a resume is being read, look again every few seconds.
    refetchInterval: (q) =>
      q.state.data?.documents.some((d) => d.parseStatus === 'queued') ? 3_000 : false,
  });

  if (query.isPending) return <ProfileSkeleton />;
  if (query.isError) {
    return (
      <Alert tone="error" title="Your profile could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const p = query.data;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: MY_PROFILE_KEY });
  const upload = (file: File) => api.candidate.profile.uploadResume(file);
  const review = pendingReview(p);
  const reading = p.documents.some((d) => d.isPrimary && d.parseStatus === 'queued');
  const editHref = `${basePath}/profile/edit`;

  return (
    <div className="grid gap-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span
            aria-hidden
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-soft text-lg font-bold text-primary-soft-foreground"
          >
            {initials(p.fullName, p.email)}
          </span>
          <div className="grid min-w-0 gap-1.5">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] break-words sm:text-[1.75rem]">
              {p.fullName ?? 'Your profile'}
            </h1>
            {p.headline || p.currentTitle ? (
              <p className="text-[15px] text-muted-foreground">
                {p.headline ?? [p.currentTitle, p.currentCompany].filter(Boolean).join(' at ')}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              {p.email ? <Contact icon={<Mail />} value={p.email} /> : null}
              {p.phone ? <Contact icon={<Phone />} value={p.phone} /> : null}
            </div>
          </div>
        </div>
        <Button variant="outline" asChild className="self-start">
          <Link href={editHref}>
            <Pencil aria-hidden /> Edit profile
          </Link>
        </Button>
      </header>

      {review ? (
        <div className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary-soft/50 p-4 sm:flex-row sm:items-center">
          <FileCheck2 className="size-5 shrink-0 text-primary" aria-hidden />
          <div className="grid flex-1 gap-0.5">
            <p className="font-semibold">We have read your resume</p>
            <p className="text-sm text-muted-foreground">
              Check the details we found. Nothing goes on your profile until you choose it.
            </p>
          </div>
          <Button asChild className="self-start sm:self-auto">
            <Link href={`${basePath}/resumes/${review.id}/review`}>
              Review details <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      ) : reading ? (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border bg-subtle p-4 text-sm"
        >
          <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden />
          Reading your resume. This usually takes under a minute.
        </div>
      ) : null}

      {p.documents.length === 0 ? <ResumeDropzone upload={upload} onUploaded={refresh} /> : null}

      <ProfileFacts profile={p} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-6">
          <ProfileSections
            profile={p}
            emptyHint={
              <Link
                href={editHref}
                className="font-semibold text-foreground underline-offset-2 hover:underline"
              >
                Add it
              </Link>
            }
          />
        </div>

        <aside className="grid gap-6">
          <CompletenessCard profile={p} editHref={editHref} />
          {p.documents.length > 0 ? (
            <ResumesCard
              title="Your resumes"
              documents={p.documents}
              upload={upload}
              download={(documentId) => api.candidate.profile.downloadResume(documentId)}
              uploadedMessage="Resume uploaded. We are reading it now."
              onUploaded={refresh}
              renderAction={(doc) =>
                doc.parseStatus === 'parsed' && !doc.reviewedAt ? (
                  <Link
                    href={`${basePath}/resumes/${doc.id}/review`}
                    className="w-fit text-sm font-semibold text-primary underline-offset-2 hover:underline"
                  >
                    Review details
                  </Link>
                ) : null
              }
            />
          ) : null}
          <VisibilityCard profile={p} />
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Preferences</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 pt-3 text-sm">
              <Pref label="Preferred locations">
                {p.preferredLocations.length > 0
                  ? p.preferredLocations.map((l) => l.name).join(', ')
                  : '—'}
              </Pref>
              <Pref label="Work mode">
                {p.workModes.length > 0
                  ? p.workModes.map((m) => WORK_MODE_LABEL[m]).join(', ')
                  : '—'}
              </Pref>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function CompletenessCard({ profile, editHref }: { profile: CandidateProfile; editHref: string }) {
  const score = profile.profileScore;
  const tips = completenessTips(profile).slice(0, 4);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Profile strength</CardTitle>
        <CardDescription>
          {score >= 80
            ? 'Recruiters have what they need to match you.'
            : 'Complete profiles are matched to more jobs.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 pt-3">
        <div className="grid gap-2">
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-semibold tracking-tight tabular-nums">{score}%</span>
            <span className="text-xs text-muted-foreground">complete</span>
          </div>
          <div
            role="progressbar"
            aria-label="Profile complete"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={score}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={`h-full rounded-full transition-[width] ${score >= 80 ? 'bg-success' : 'bg-primary'}`}
              style={{ width: `${score}%` }}
            />
          </div>
        </div>
        {tips.length > 0 ? (
          <ul className="grid gap-1.5 text-sm">
            {tips.map((t) => (
              <li key={t.key}>
                <Link
                  href={editHref}
                  className="flex items-center justify-between gap-2 rounded-md py-1 hover:text-primary"
                >
                  <span>{t.label}</span>
                  <span className="shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
                    +{t.weight}%
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Contact({ icon, value }: { icon: ReactNode; value: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span aria-hidden className="[&_svg]:size-3.5">
        {icon}
      </span>
      <span className="truncate">{value}</span>
    </span>
  );
}

function Pref({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      <p>{children}</p>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="grid gap-6" aria-busy aria-label="Loading your profile">
      <div className="flex items-center gap-4">
        <Skeleton className="size-14 rounded-full" />
        <Skeleton className="h-9 w-1/2" />
      </div>
      <Skeleton className="h-20" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
