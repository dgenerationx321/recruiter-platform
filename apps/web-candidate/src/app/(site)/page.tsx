import type { PublicJobListItem } from '@recruit/contracts';
import { Button } from '@recruit/ui';
import { ArrowRight, BellRing, ListChecks, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { JobCard } from '../../components/jobs/job-card';
import { JobSearchBar } from '../../components/jobs/job-search-bar';
import { searchJobs } from '../../lib/job-board';

/** The latest jobs are refreshed at most once a minute. */
export const revalidate = 60;

const POINTS = [
  {
    icon: ListChecks,
    title: 'Know where you stand',
    body: 'Every application shows its stage, from screening to interview.',
  },
  {
    icon: BellRing,
    title: 'Hear back faster',
    body: 'Recruiters review your profile and tell you what happens next.',
  },
  {
    icon: ShieldCheck,
    title: 'Your data, your call',
    body: 'Employers see your profile only after you agree to share it.',
  },
];

const POPULAR = ['Java', 'Sales', 'Accounts', 'Data analyst', 'Customer support', 'Nurse'];

export default async function HomePage() {
  // The page still renders (without the list) if the API is unreachable, e.g. during a build.
  let latest: PublicJobListItem[] = [];
  try {
    latest = (await searchJobs({ sort: 'recent', pageSize: 6 })).items;
  } catch {
    latest = [];
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <section className="grid gap-6 py-14 sm:py-20 lg:max-w-3xl">
        <h1 className="font-display text-[2.5rem] leading-[1.05] font-medium tracking-[-0.02em] text-balance sm:text-6xl">
          Jobs that fit you, and a clear answer every time.
        </h1>
        <p className="max-w-xl text-lg text-pretty text-muted-foreground">
          TalentBridge recruiters hire for leading employers across India. Create your profile once,
          apply in minutes and track every application.
        </p>
        <JobSearchBar size="lg" />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Popular:</span>
          {POPULAR.map((term) => (
            <Link
              key={term}
              href={`/jobs?q=${encodeURIComponent(term)}`}
              className="rounded-full border bg-card px-3 py-1 font-medium hover:border-primary/40 hover:text-primary"
            >
              {term}
            </Link>
          ))}
        </div>
      </section>

      {latest.length > 0 ? (
        <section aria-labelledby="latest" className="grid gap-4 border-t py-12">
          <div className="flex items-end justify-between gap-4">
            <h2 id="latest" className="text-xl font-semibold tracking-[-0.01em]">
              Latest jobs
            </h2>
            <Link
              href="/jobs"
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
            >
              See all jobs <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {latest.map((job) => (
              <li key={job.id}>
                <JobCard job={job} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Why TalentBridge" className="grid gap-4 border-t py-12 sm:grid-cols-3">
        {POINTS.map(({ icon: Icon, title, body }) => (
          <div key={title} className="grid gap-2">
            <Icon className="size-5 text-primary" aria-hidden />
            <h2 className="font-semibold">{title}</h2>
            <p className="text-sm text-muted-foreground">{body}</p>
          </div>
        ))}
      </section>

      <section className="mb-14 grid gap-4 rounded-2xl border bg-card p-6 sm:flex sm:items-center sm:justify-between sm:p-8">
        <div className="grid gap-1">
          <h2 className="text-lg font-semibold">Let recruiters find you</h2>
          <p className="text-sm text-muted-foreground">
            Upload your resume once. We read it, you check it, and matching jobs come to you.
          </p>
        </div>
        <Button asChild size="lg">
          <Link href="/login">Create your profile</Link>
        </Button>
      </section>
    </div>
  );
}
