'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, formatIstDateTime, initials, relativeTime } from '@recruit/auth-ui';
import {
  CANDIDATE_SOURCE_LABEL,
  CANDIDATE_VISIBILITY_LABEL,
  type InternalCandidateDetail,
  type RevealedContact,
  WORK_MODE_LABEL,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Copy, Eye, Mail, Pencil, Phone } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { candidateKey } from '../lib/format';
import { ProfileFacts, ProfileSections } from './profile-sections';
import { ResumesCard } from './resumes-card';

/** A recruiter's view of one candidate (FR-REC-07): profile, masked contacts and resumes. */
export function CandidateDetailView({ id, basePath }: { id: string; basePath: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: candidateKey(id),
    queryFn: () => api.internal.candidates.get(id),
    // While a resume is being read, look again every few seconds for the filled-in profile.
    refetchInterval: (q) =>
      q.state.data?.documents.some((d) => d.parseStatus === 'queued') ? 3_000 : false,
  });

  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    return (
      <div className="grid gap-6">
        <BackLink href={basePath} />
        <Alert tone="error" title="This candidate could not be loaded">
          {describeError(query.error)}
        </Alert>
      </div>
    );
  }
  const c = query.data;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: candidateKey(id) });

  return (
    <div className="grid gap-6">
      <BackLink href={basePath} />

      <header className="grid gap-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-soft text-lg font-bold text-primary-soft-foreground"
            >
              {initials(c.fullName, null)}
            </span>
            <div className="grid min-w-0 gap-1.5">
              <h1 className="text-2xl font-semibold tracking-[-0.02em] break-words sm:text-[1.75rem]">
                {c.fullName ?? 'Name not given'}
              </h1>
              {c.headline || c.currentTitle ? (
                <p className="text-[15px] text-muted-foreground">
                  {c.headline ?? [c.currentTitle, c.currentCompany].filter(Boolean).join(' at ')}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>{CANDIDATE_SOURCE_LABEL[c.source]}</Badge>
                {c.visibility !== 'recruiters' ? (
                  <Badge tone={c.visibility === 'hidden' ? 'danger' : 'neutral'}>
                    {CANDIDATE_VISIBILITY_LABEL[c.visibility]}
                  </Badge>
                ) : null}
                <Badge tone={c.profileScore >= 70 ? 'success' : 'neutral'}>
                  Profile {c.profileScore}% complete
                </Badge>
              </div>
            </div>
          </div>
          {c.can.edit ? (
            <Button variant="outline" asChild className="self-start">
              <Link href={`${basePath}/${c.id}/edit`}>
                <Pencil aria-hidden /> Edit profile
              </Link>
            </Button>
          ) : null}
        </div>

        <ContactRow candidate={c} />

        <ProfileFacts profile={c} />
      </header>

      {c.possibleDuplicate ? (
        <Alert tone="warning" title="This may be the same person as another profile">
          Same name and date of birth, or a contact already on file, as{' '}
          <Link
            href={`${basePath}/${c.possibleDuplicate.id}`}
            className="font-semibold underline underline-offset-2"
          >
            {c.possibleDuplicate.fullName ?? 'another candidate'}
          </Link>
          . Check before adding them to a job.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-6">
          <ProfileSections profile={c} />
        </div>

        <aside className="grid gap-6">
          <ResumesCard
            documents={c.documents}
            {...(c.can.edit
              ? { upload: (file: File) => api.internal.candidates.uploadResume(c.id, file) }
              : {})}
            download={(documentId) => api.internal.candidates.downloadResume(c.id, documentId)}
            uploadedMessage="Resume uploaded. Empty profile fields fill in once it has been read."
            onUploaded={refresh}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Preferences</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 pt-3 text-sm">
              <Pref label="Preferred locations">
                {c.preferredLocations.length > 0
                  ? c.preferredLocations.map((l) => l.name).join(', ')
                  : '—'}
              </Pref>
              <Pref label="Work mode">
                {c.workModes.length > 0
                  ? c.workModes.map((m) => WORK_MODE_LABEL[m]).join(', ')
                  : '—'}
              </Pref>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Record</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 pt-3 text-sm">
              <Pref label="Added">
                <time dateTime={c.createdAt} title={formatIstDateTime(c.createdAt)}>
                  {relativeTime(c.createdAt)}
                </time>
                {c.createdBy ? ` by ${c.createdBy.fullName ?? c.createdBy.email}` : ''}
              </Pref>
              <Pref label="Updated">
                <time dateTime={c.updatedAt} title={formatIstDateTime(c.updatedAt)}>
                  {relativeTime(c.updatedAt)}
                </time>
              </Pref>
              <Pref label="Last active on the portal">
                {c.lastActiveAt ? relativeTime(c.lastActiveAt) : 'Never'}
              </Pref>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

/** Masked email and phone; "Reveal" fetches the real values, which the API logs every time. */
function ContactRow({ candidate }: { candidate: InternalCandidateDetail }) {
  const api = useApiClient();
  const [revealed, setRevealed] = useState<RevealedContact | null>(null);
  const [loading, setLoading] = useState(false);
  const { contact } = candidate;
  if (!contact.email && !contact.phone) {
    return <p className="text-sm text-muted-foreground">No email or phone on file.</p>;
  }

  async function reveal() {
    setLoading(true);
    try {
      setRevealed(await api.internal.candidates.revealContact(candidate.id));
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setLoading(false);
    }
  }

  const email = revealed ? revealed.email : contact.email;
  const phone = revealed ? revealed.phone : contact.phone;
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-subtle px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
        {email ? (
          <ContactValue
            icon={<Mail />}
            label="Email"
            value={email}
            copy={Boolean(revealed)}
            href={revealed ? `mailto:${email}` : undefined}
          />
        ) : null}
        {phone ? (
          <ContactValue
            icon={<Phone />}
            label="Phone"
            value={phone}
            copy={Boolean(revealed)}
            href={revealed ? `tel:${phone}` : undefined}
          />
        ) : null}
      </div>
      {contact.canReveal && !revealed ? (
        <Button size="sm" variant="outline" loading={loading} onClick={() => void reveal()}>
          <Eye aria-hidden /> Reveal contact
        </Button>
      ) : revealed ? (
        <p className="text-xs text-muted-foreground">Revealed. This view is recorded.</p>
      ) : null}
    </div>
  );
}

function ContactValue({
  icon,
  label,
  value,
  copy,
  href,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  copy: boolean;
  href: string | undefined;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <span className="text-muted-foreground [&_svg]:size-4" aria-hidden>
        {icon}
      </span>
      <span className="sr-only">{label}: </span>
      {href ? (
        <a href={href} className="truncate font-medium hover:underline">
          {value}
        </a>
      ) : (
        <span className="truncate font-medium tabular-nums">{value}</span>
      )}
      {copy ? (
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(value).then(() => toast.success(`${label} copied`))
          }
          aria-label={`Copy ${label.toLowerCase()}`}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Copy className="size-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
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

function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden /> Candidates
    </Link>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-6" aria-busy aria-label="Loading candidate">
      <Skeleton className="h-5 w-28" />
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
