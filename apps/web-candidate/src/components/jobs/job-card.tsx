import type { PublicJobListItem } from '@recruit/contracts';
import { formatCtc, formatExperience } from '@recruit/jobs-ui';
import { BriefcaseBusiness, IndianRupee, MapPin } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { modeLabel, placeLabel, postedLabel } from '../../lib/job-format';

/** One job in a list. The title link stretches over the card, so it is a single tab stop. */
export function JobCard({
  job,
  headingLevel = 3,
}: {
  job: PublicJobListItem;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <article className="group relative grid gap-3 rounded-xl border bg-card p-5 transition-colors hover:border-primary/40 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <Heading className="text-[17px] leading-snug font-semibold text-balance">
            <Link
              href={`/jobs/${job.slug}`}
              className="outline-none after:absolute after:inset-0 after:rounded-xl group-hover:text-primary"
            >
              {job.title}
            </Link>
          </Heading>
          <p className="text-sm text-muted-foreground">{job.company ?? 'Confidential company'}</p>
        </div>
        <time
          dateTime={job.postedAt}
          className="shrink-0 text-xs whitespace-nowrap text-muted-foreground"
        >
          {postedLabel(job.postedAt)}
        </time>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm" aria-label="Key facts">
        <Fact icon={<BriefcaseBusiness />}>
          {formatExperience(job.minExpMonths, job.maxExpMonths)}
        </Fact>
        <Fact icon={<IndianRupee />}>{formatCtc(job.minCtcPaise, job.maxCtcPaise)}</Fact>
        <Fact icon={<MapPin />}>
          {placeLabel(job)}
          {job.locations.length > 0 ? (
            <span className="text-muted-foreground"> · {modeLabel(job)}</span>
          ) : null}
        </Fact>
      </ul>
      {job.snippet ? (
        <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{job.snippet}</p>
      ) : null}
      {job.skills.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Skills">
          {job.skills.map((s) => (
            <li key={s} className="rounded-md bg-subtle px-2 py-0.5 text-xs font-medium">
              {s}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="inline-flex min-w-0 items-center gap-1.5">
      <span aria-hidden className="text-muted-foreground [&_svg]:size-3.5">
        {icon}
      </span>
      <span className="truncate">{children}</span>
    </li>
  );
}
