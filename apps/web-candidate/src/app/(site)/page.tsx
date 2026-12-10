import type { BannerTone, PublicJobListItem } from '@recruit/contracts';
import { Button, cn } from '@recruit/ui';
import { ArrowRight, BellRing, ListChecks, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { JobCard } from '../../components/jobs/job-card';
import { JobSearchBar } from '../../components/jobs/job-search-bar';
import { searchJobs } from '../../lib/job-board';
import { getSiteContent } from '../../lib/site-content';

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

const HEADLINE = 'Jobs that fit you, and a clear answer every time.';
const SUBLINE =
  'TalentBridge recruiters hire for leading employers across India. Create your profile once, apply in minutes and track every application.';

const BANNER_STYLE: Record<BannerTone, string> = {
  brand: 'border-primary/30 bg-primary/5',
  accent: 'border-accent/40 bg-accent/10',
  neutral: 'bg-card',
};

/** An own-site path stays in the tab; https links open a new one. */
function CtaLink({ href, label }: { href: string; label: string }) {
  const external = href.startsWith('https://');
  return (
    <Button asChild size="sm" variant="outline" className="shrink-0">
      {external ? (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {label}
        </a>
      ) : (
        <Link href={href}>{label}</Link>
      )}
    </Button>
  );
}

export default async function HomePage() {
  // The page still renders (without the list) if the API is unreachable, e.g. during a build.
  const [site, latest] = await Promise.all([
    // Admin-edited content (FR-ADM-11); built-in wording when none is set.
    getSiteContent(),
    searchJobs({ sort: 'recent', pageSize: 6 })
      .then((r): PublicJobListItem[] => r.items)
      .catch((): PublicJobListItem[] => []),
  ]);
  const { home, banners } = site;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <section className="grid gap-6 py-14 sm:py-20 lg:max-w-3xl">
        <h1 className="font-display text-[2.5rem] leading-[1.05] font-medium tracking-[-0.02em] text-balance sm:text-6xl">
          {home.headline || HEADLINE}
        </h1>
        <p className="max-w-xl text-lg text-pretty text-muted-foreground">
          {home.subline || SUBLINE}
        </p>
        <JobSearchBar size="lg" />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Popular:</span>
          {home.popularSearches.map((term) => (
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

      {banners.length > 0 ? (
        <section aria-label="News" className="grid gap-3 pb-12">
          {banners.map((b) => (
            <div
              key={b.id}
              className={cn(
                'flex flex-col gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between',
                BANNER_STYLE[b.tone],
              )}
            >
              <div className="grid gap-1">
                <h2 className="font-semibold">{b.title}</h2>
                {b.body ? <p className="text-sm text-muted-foreground">{b.body}</p> : null}
              </div>
              {b.ctaLabel && b.ctaHref ? <CtaLink href={b.ctaHref} label={b.ctaLabel} /> : null}
            </div>
          ))}
        </section>
      ) : null}

      {home.featuredCompanies.length > 0 ? (
        <section aria-labelledby="hiring-now" className="grid gap-4 border-t py-12">
          <h2 id="hiring-now" className="text-xl font-semibold tracking-[-0.01em]">
            Hiring now
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {home.featuredCompanies.map((c) => (
              <li key={c.name}>
                <Link
                  href={`/jobs?q=${encodeURIComponent(c.searchTerm || c.name)}`}
                  className="flex h-20 items-center justify-center rounded-xl border bg-card px-4 text-center font-semibold hover:border-primary/40"
                >
                  {c.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- admin-provided logos on any https host
                    <img
                      src={c.logoUrl}
                      alt={c.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="max-h-10 max-w-full object-contain"
                    />
                  ) : (
                    c.name
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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
