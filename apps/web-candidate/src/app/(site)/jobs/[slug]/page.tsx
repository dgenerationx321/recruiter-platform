import {
  EMPLOYMENT_TYPE_LABEL,
  jobPostingJsonLd,
  QUESTION_TYPE_LABEL,
  scriptJson,
  WORK_MODE_LABEL,
} from '@recruit/contracts';
import { ApplyButton } from '@recruit/applications-ui';
import { SaveJobButton } from '../../../../components/jobs/save-job-button';
import { deadlineLabel, formatCtc, formatExperience, JobDescription } from '@recruit/jobs-ui';
import { BRAND_NAME } from '@recruit/ui';
import {
  ArrowLeft,
  BriefcaseBusiness,
  CalendarClock,
  IndianRupee,
  MapPin,
  Sparkles,
  Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { getJob, siteUrl } from '../../../../lib/job-board';
import { modeLabel, placeLabel, postedLabel } from '../../../../lib/job-format';

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const job = await getJob((await params).slug);
  if (!job) return { title: 'Job not found', robots: { index: false } };
  const where = job.locations.length > 0 ? ` in ${job.locations.slice(0, 2).join(', ')}` : '';
  const title = `${job.title}${job.company ? ` at ${job.company}` : ''}${where}`;
  return {
    title,
    description: job.snippet,
    alternates: { canonical: siteUrl(`/jobs/${job.slug}`) },
    openGraph: {
      title,
      description: job.snippet,
      type: 'website',
      url: siteUrl(`/jobs/${job.slug}`),
    },
  };
}

export default async function JobPage({ params }: { params: Params }) {
  const job = await getJob((await params).slug);
  if (!job) notFound();
  const url = siteUrl(`/jobs/${job.slug}`);
  const deadline = deadlineLabel(job.closesAt);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 pb-28 sm:px-6 sm:py-10 lg:pb-10">
      <script
        type="application/ld+json"
        // Escaped by scriptJson, so the description cannot end the tag.
        dangerouslySetInnerHTML={{
          __html: scriptJson(
            jobPostingJsonLd(job, { url, siteName: BRAND_NAME, siteUrl: siteUrl('/') }),
          ),
        }}
      />
      <Link
        href="/jobs"
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> All jobs
      </Link>

      <header className="grid gap-5 rounded-2xl border bg-card p-5 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="grid gap-1.5">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-balance sm:text-[2rem] sm:leading-tight">
              {job.title}
            </h1>
            <p className="text-[15px] text-muted-foreground">
              {job.company ?? 'Confidential company'} · Posted{' '}
              {postedLabel(job.postedAt).toLowerCase()}
            </p>
          </div>
          <div className="hidden gap-2 sm:flex">
            <SaveJobButton jobId={job.id} slug={job.slug} />
            <ApplyButton jobId={job.id} slug={job.slug} />
          </div>
        </div>
        <Link
          href={`/account/resume-help?job=${job.id}&title=${encodeURIComponent(job.title)}`}
          className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
        >
          <Sparkles className="size-4" aria-hidden /> How well does my profile match this job?
        </Link>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Fact icon={<BriefcaseBusiness />} label="Experience">
            {formatExperience(job.minExpMonths, job.maxExpMonths)}
          </Fact>
          <Fact icon={<IndianRupee />} label="Salary">
            {formatCtc(job.minCtcPaise, job.maxCtcPaise)}
          </Fact>
          <Fact icon={<MapPin />} label="Location">
            {placeLabel(job)}
          </Fact>
          <Fact icon={<CalendarClock />} label="Work mode">
            {modeLabel(job)}
          </Fact>
        </dl>
        {deadline ? (
          <p className="text-sm font-medium text-warning-foreground">{deadline}</p>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-6">
          <section aria-labelledby="jd" className="rounded-2xl border bg-card p-5 sm:p-7">
            <h2 id="jd" className="mb-4 text-lg font-semibold">
              About the role
            </h2>
            <JobDescription html={job.description} />
          </section>

          {job.questions.length > 0 ? (
            <section aria-labelledby="questions" className="rounded-2xl border bg-card p-5 sm:p-7">
              <h2 id="questions" className="text-lg font-semibold">
                You will be asked
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                A few quick questions when you apply.
              </p>
              <ol className="mt-4 grid list-decimal gap-2 pl-5 text-[15px] marker:text-muted-foreground">
                {job.questions.map((q) => (
                  <li key={q.id}>
                    {q.prompt}{' '}
                    <span className="text-xs text-muted-foreground">
                      ({QUESTION_TYPE_LABEL[q.type]}
                      {q.isRequired ? '' : ', optional'})
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>

        <aside className="grid gap-6">
          {job.skills.length > 0 ? (
            <section aria-labelledby="skills" className="rounded-2xl border bg-card p-5">
              <h2 id="skills" className="mb-3 text-base font-semibold">
                Skills
              </h2>
              <ul className="flex flex-wrap gap-1.5">
                {job.skills.map((s) => (
                  <li key={s} className="rounded-md bg-subtle px-2.5 py-1 text-sm font-medium">
                    {s}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby="details" className="rounded-2xl border bg-card p-5">
            <h2 id="details" className="mb-3 text-base font-semibold">
              Job details
            </h2>
            <dl className="grid gap-3 text-sm">
              <Row label="Job type">{EMPLOYMENT_TYPE_LABEL[job.employmentType]}</Row>
              <Row label="Work mode">{WORK_MODE_LABEL[job.workMode]}</Row>
              {job.locations.length > 0 ? (
                <Row label="Locations">{job.locations.join(', ')}</Row>
              ) : null}
              <Row label="Openings">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="size-3.5 text-muted-foreground" aria-hidden />
                  {job.openings}
                </span>
              </Row>
              <Row label="Posted">
                <time dateTime={job.postedAt}>
                  {new Date(job.postedAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    timeZone: 'Asia/Kolkata',
                  })}
                </time>
              </Row>
            </dl>
          </section>
        </aside>
      </div>

      {/* On phones the apply button stays in reach while reading the description. */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t bg-background/95 p-3 backdrop-blur sm:hidden">
        <SaveJobButton jobId={job.id} slug={job.slug} />
        <ApplyButton jobId={job.id} slug={job.slug} className="flex-1" />
      </div>
    </div>
  );
}

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1">
      <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase [&_svg]:size-3.5">
        <span aria-hidden>{icon}</span>
        {label}
      </dt>
      <dd className="truncate text-[15px] font-semibold">{children}</dd>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}
