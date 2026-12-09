import type { CandidateProfile, InternalCandidateDetail } from '@recruit/contracts';
import { Card, CardContent, CardHeader, CardTitle } from '@recruit/ui';
import {
  BriefcaseBusiness,
  Clock3,
  GraduationCap,
  IndianRupee,
  MapPin,
  Target,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { formatExpMonths, formatLakhs, formatMonth, formatNotice } from '../lib/format';

type AnyProfile = CandidateProfile | InternalCandidateDetail;

/** Experience, pay, notice and location at a glance. */
export function ProfileFacts({ profile: c }: { profile: AnyProfile }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-5 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
      <Fact
        icon={<BriefcaseBusiness />}
        label="Experience"
        value={formatExpMonths(c.totalExpMonths)}
      />
      <Fact icon={<IndianRupee />} label="Current CTC" value={formatLakhs(c.currentCtcPaise)} />
      <Fact icon={<Target />} label="Expected CTC" value={formatLakhs(c.expectedCtcPaise)} />
      <Fact icon={<Clock3 />} label="Notice" value={formatNotice(c.noticeDays)} />
      <Fact
        icon={<MapPin />}
        label="Location"
        value={c.currentLocation ? c.currentLocation.name : '—'}
      />
    </dl>
  );
}

/** Summary, skills, work history and education, read-only. */
export function ProfileSections({
  profile: c,
  emptyHint,
}: {
  profile: AnyProfile;
  /** Shown after "No … yet." when a section is empty, e.g. a nudge to edit the profile. */
  emptyHint?: ReactNode;
}) {
  return (
    <>
      {c.summary ? (
        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-[15px] leading-relaxed whitespace-pre-line">{c.summary}</p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Skills</CardTitle>
        </CardHeader>
        <CardContent>
          {c.skills.length === 0 ? (
            <Empty hint={emptyHint}>No skills yet.</Empty>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {c.skills.map((s) => (
                <li
                  key={s.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border bg-subtle px-3 py-1.5 text-sm font-medium"
                >
                  {s.name}
                  {s.years !== null ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {s.years} yr{s.years === 1 ? '' : 's'}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Work history</CardTitle>
        </CardHeader>
        <CardContent>
          {c.experiences.length === 0 ? (
            <Empty hint={emptyHint}>No work history yet.</Empty>
          ) : (
            <ol className="relative grid gap-5 border-l pl-5">
              {c.experiences.map((e) => (
                <li key={e.id} className="relative grid gap-0.5">
                  <span
                    aria-hidden
                    className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-card ring-1 ring-border ${e.isCurrent ? 'bg-primary' : 'bg-muted-foreground/40'}`}
                  />
                  <p className="font-semibold">{e.title}</p>
                  <p className="text-sm">{e.company}</p>
                  <p className="text-xs text-muted-foreground">
                    {period(e.startMonth, e.endMonth, e.isCurrent)}
                  </p>
                  {e.description ? (
                    <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
                      {e.description}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Education</CardTitle>
        </CardHeader>
        <CardContent>
          {c.educations.length === 0 ? (
            <Empty hint={emptyHint}>No education yet.</Empty>
          ) : (
            <ul className="grid gap-4">
              {c.educations.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <GraduationCap
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <div className="grid gap-0.5">
                    <p className="font-semibold">
                      {e.degree}
                      {e.specialization ? `, ${e.specialization}` : ''}
                    </p>
                    {e.institution ? <p className="text-sm">{e.institution}</p> : null}
                    <p className="text-xs text-muted-foreground">{years(e)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** "Apr 2021 – Present". */
export function period(start: string | null, end: string | null, current: boolean): string {
  const from = formatMonth(start);
  const to = current ? 'Present' : formatMonth(end);
  if (!from && !to) return '';
  return `${from || '?'} – ${to || '?'}`;
}

/** "2014–2018 · 8.2 CGPA". */
export function years(e: {
  startYear: number | null;
  endYear: number | null;
  grade: string | null;
}): string {
  return [
    e.startYear && e.endYear ? `${e.startYear}–${e.endYear}` : (e.endYear ?? e.startYear),
    e.grade,
  ]
    .filter(Boolean)
    .join(' · ');
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="grid gap-1 bg-card px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase [&_svg]:size-3.5">
        <span aria-hidden>{icon}</span>
        {label}
      </dt>
      <dd className="truncate text-sm font-semibold tabular-nums" title={value}>
        {value}
      </dd>
    </div>
  );
}

function Empty({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <p className="text-sm text-muted-foreground">
      {children}
      {hint ? <> {hint}</> : null}
    </p>
  );
}
