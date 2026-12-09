import { type JobBoardQuery, JobBoardQuerySchema } from '@recruit/contracts';
import { cn } from '@recruit/ui';
import { ChevronLeft, ChevronRight, SearchX } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { JobCard } from '../../../components/jobs/job-card';
import { activeFilters, JobFilters } from '../../../components/jobs/job-filters';
import { JobSearchBar } from '../../../components/jobs/job-search-bar';
import { boardParams, searchJobs, siteUrl } from '../../../lib/job-board';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function heading(q: JobBoardQuery): string {
  const what = q.q ? `${q.q} jobs` : 'Jobs';
  return q.location ? `${what} in ${q.location}` : what;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const query = JobBoardQuerySchema.parse(await searchParams);
  const title = heading(query);
  // Keyword and place pages are worth indexing; filtered or deep pages are not.
  const indexable = activeFilters(query) === 0 && query.page === 1 && query.sort === 'relevance';
  const canonical = new URLSearchParams();
  if (query.q) canonical.set('q', query.q);
  if (query.location) canonical.set('location', query.location);
  return {
    title,
    description: `${title}: verified openings from employers across India. Apply in minutes and track every application.`,
    alternates: { canonical: siteUrl(`/jobs${canonical.size ? `?${canonical}` : ''}`) },
    robots: indexable ? undefined : { index: false, follow: true },
  };
}

export default async function JobsPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const query = JobBoardQuerySchema.parse(raw);
  const result = await searchJobs(boardParams(raw));
  const pages = Math.max(1, Math.ceil(Math.min(result.total, 1_000) / result.pageSize));
  const active = activeFilters(query);
  const first = (result.page - 1) * result.pageSize + 1;
  const last = first + result.items.length - 1;

  const href = (changes: Record<string, string | null>) => {
    const params = boardParams(raw);
    for (const [key, value] of Object.entries(changes)) {
      params.delete(key);
      if (value) params.set(key, value);
    }
    const s = params.toString();
    return s ? `/jobs?${s}` : '/jobs';
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="grid gap-4">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-[1.75rem]">
          {heading(query)}
        </h1>
        <JobSearchBar q={query.q} location={query.location} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
        <JobFilters query={query} active={active} />

        <section aria-labelledby="results-heading" className="grid min-w-0 gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="results-heading" className="text-sm text-muted-foreground" aria-live="polite">
              {result.total === 0
                ? 'No jobs found'
                : `Showing ${first}–${last} of ${result.total.toLocaleString('en-IN')} job${result.total === 1 ? '' : 's'}`}
            </h2>
            {query.q ? (
              <nav aria-label="Sort" className="flex rounded-lg border bg-card p-0.5 text-sm">
                {(['relevance', 'recent'] as const).map((sort) => (
                  <Link
                    key={sort}
                    href={href({ sort: sort === 'relevance' ? null : sort, page: null })}
                    aria-current={query.sort === sort ? 'true' : undefined}
                    className={cn(
                      'rounded-md px-3 py-1.5 font-semibold',
                      query.sort === sort
                        ? 'bg-primary-soft text-primary-soft-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {sort === 'relevance' ? 'Most relevant' : 'Newest'}
                  </Link>
                ))}
              </nav>
            ) : null}
          </div>

          {result.items.length === 0 ? (
            <div className="grid justify-items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-14 text-center">
              <SearchX className="size-6 text-muted-foreground" aria-hidden />
              <p className="font-semibold">No jobs match this search</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Try fewer words, a nearby city or fewer filters.
              </p>
              {active > 0 || query.q || query.location ? (
                <Link href="/jobs" className="text-sm font-semibold text-primary hover:underline">
                  See all jobs
                </Link>
              ) : null}
            </div>
          ) : (
            <ol className="grid gap-3">
              {result.items.map((job) => (
                <li key={job.id}>
                  <JobCard job={job} />
                </li>
              ))}
            </ol>
          )}

          {pages > 1 ? (
            <nav aria-label="Pages" className="flex items-center justify-between gap-3 pt-2">
              <PageLink
                href={result.page > 1 ? href({ page: String(result.page - 1) }) : null}
                rel="prev"
              >
                <ChevronLeft aria-hidden /> Previous
              </PageLink>
              <span className="text-sm text-muted-foreground tabular-nums">
                Page {result.page} of {pages}
              </span>
              <PageLink
                href={result.page < pages ? href({ page: String(result.page + 1) }) : null}
                rel="next"
              >
                Next <ChevronRight aria-hidden />
              </PageLink>
            </nav>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function PageLink({
  href,
  rel,
  children,
}: {
  href: string | null;
  rel: 'prev' | 'next';
  children: React.ReactNode;
}) {
  const style =
    'inline-flex h-10 items-center gap-1 rounded-md border bg-card px-3 text-sm font-semibold [&_svg]:size-4';
  return href ? (
    <Link href={href} rel={rel} className={cn(style, 'hover:bg-subtle')}>
      {children}
    </Link>
  ) : (
    <span aria-disabled className={cn(style, 'opacity-50')}>
      {children}
    </span>
  );
}
