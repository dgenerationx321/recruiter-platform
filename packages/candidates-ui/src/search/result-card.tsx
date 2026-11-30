'use client';

import { initials, relativeTime } from '@recruit/auth-ui';
import { CANDIDATE_SOURCE_LABEL, type CandidateSearchHit } from '@recruit/contracts';
import { Badge, cn } from '@recruit/ui';
import { BriefcaseBusiness, Clock3, IndianRupee, MapPin } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatExpMonths, formatLakhs, formatNotice } from '../lib/format';

/**
 * Elasticsearch highlights arrive HTML-encoded with matches in <mark>. Anything else that looks
 * like a tag is dropped, so only the highlight markup can ever render.
 */
function safeHighlight(fragment: string): string {
  return fragment.replace(/<(?!\/?mark>)[^>]*>/g, '');
}

/** One search result: who, where they are now, the numbers recruiters screen on, and why it matched. */
export function ResultCard({
  hit,
  href,
  pickedSkills,
}: {
  hit: CandidateSearchHit;
  href: string;
  pickedSkills: string[];
}) {
  const title = [hit.currentTitle, hit.currentCompany].filter(Boolean).join(' at ');
  const picked = new Set(pickedSkills.map((s) => s.toLowerCase()));
  return (
    <article className="group relative rounded-xl border bg-card p-4 shadow-card transition-[border-color,box-shadow] hover:border-input hover:shadow-pop sm:p-5">
      <div className="flex items-start gap-3 sm:gap-4">
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-soft-foreground"
        >
          {initials(hit.fullName, null)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 truncate text-base font-semibold">
              {/* The whole card is the link target; the name carries the accessible name. */}
              <Link
                href={href}
                className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none group-has-[a:focus-visible]:outline-2 group-has-[a:focus-visible]:outline-ring hover:underline"
              >
                {hit.fullName ?? 'Name not given'}
              </Link>
            </h3>
            {hit.possibleDuplicateOfId ? <Badge tone="accent">Possible duplicate</Badge> : null}
            <Badge tone="neutral" className="hidden sm:inline-flex">
              {CANDIDATE_SOURCE_LABEL[hit.source]}
            </Badge>
          </div>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            {title || hit.headline || 'No current role given'}
          </p>
        </div>
        <Completeness score={hit.profileScore} />
      </div>

      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm sm:pl-15">
        <Fact icon={<BriefcaseBusiness />} label="Experience">
          {formatExpMonths(hit.totalExpMonths)}
        </Fact>
        {hit.currentCtcPaise !== null || hit.expectedCtcPaise !== null ? (
          <Fact icon={<IndianRupee />} label="CTC, current to expected">
            {formatLakhs(hit.currentCtcPaise)}
            {hit.expectedCtcPaise !== null ? ` → ${formatLakhs(hit.expectedCtcPaise)}` : ''}
          </Fact>
        ) : null}
        {hit.noticeDays !== null ? (
          <Fact icon={<Clock3 />} label="Notice period">
            {formatNotice(hit.noticeDays)}
          </Fact>
        ) : null}
        {hit.currentLocation ? (
          <Fact icon={<MapPin />} label="Location">
            {hit.currentLocation.name}
          </Fact>
        ) : null}
      </dl>

      {hit.skills.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-1.5 sm:pl-15" aria-label="Skills">
          {hit.skills.map((skill) => (
            <li
              key={skill}
              className={cn(
                'rounded-md px-2 py-0.5 text-xs font-medium',
                picked.has(skill.toLowerCase())
                  ? 'bg-primary-soft text-primary-soft-foreground ring-1 ring-primary/30'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              {skill}
            </li>
          ))}
        </ul>
      ) : null}

      {hit.highlights.length > 0 ? (
        <div className="mt-3 grid gap-1 border-l-2 border-primary/30 pl-3 text-sm leading-relaxed text-muted-foreground sm:ml-15 [&_mark]:rounded-sm [&_mark]:bg-accent-soft [&_mark]:px-0.5 [&_mark]:text-accent-foreground">
          {hit.highlights.slice(0, 2).map((fragment, i) => (
            <p
              key={i}
              className="line-clamp-2"
              dangerouslySetInnerHTML={{ __html: safeHighlight(fragment) }}
            />
          ))}
        </div>
      ) : null}

      <p className="mt-3 text-xs text-muted-foreground sm:pl-15">
        Updated {relativeTime(hit.updatedAt)}
        {hit.lastActiveAt ? ` · Active ${relativeTime(hit.lastActiveAt)}` : ''}
      </p>
    </article>
  );
}

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <dt className="text-muted-foreground [&_svg]:size-4" title={label}>
        <span className="sr-only">{label}</span>
        <span aria-hidden>{icon}</span>
      </dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}

/** Profile completeness as a small ring, so thin profiles stand out at a glance. */
function Completeness({ score }: { score: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  const tone = score >= 70 ? 'text-success' : score >= 40 ? 'text-accent' : 'text-muted-foreground';
  return (
    <div className="relative size-10 shrink-0" title="Profile completeness">
      <svg viewBox="0 0 36 36" className={cn('size-10 -rotate-90', tone)} aria-hidden>
        <circle cx="18" cy="18" r={r} fill="none" className="stroke-muted" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * c} ${c}`}
        />
      </svg>
      <span
        aria-hidden
        className="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums"
      >
        {score}
      </span>
      <span className="sr-only">Profile {score}% complete</span>
    </div>
  );
}
