import {
  EMPLOYMENT_TYPE_LABEL,
  EMPLOYMENT_TYPES,
  type JobBoardQuery,
  POSTED_WITHIN_DAYS,
  WORK_MODE_LABEL,
  WORK_MODES,
} from '@recruit/contracts';
import { Button, Select } from '@recruit/ui';
import { SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const EXPERIENCE = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20];
const SALARY = [3, 5, 8, 10, 15, 20, 30, 50];

/**
 * The job-board filters as a GET form: keywords and place ride along as hidden fields so the
 * filters narrow the current search. On small screens it folds into a "Filters" disclosure.
 */
export function JobFilters({ query, active }: { query: JobBoardQuery; active: number }) {
  // Rendered twice (phone disclosure, desktop sidebar), so ids carry a prefix.
  const form = (prefix: string) => (
    <form action="/jobs" method="get" className="grid gap-5">
      {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
      {query.location ? <input type="hidden" name="location" value={query.location} /> : null}
      {query.sort !== 'relevance' ? <input type="hidden" name="sort" value={query.sort} /> : null}

      <Group label="Your experience" htmlFor={`${prefix}-exp`}>
        <Select id={`${prefix}-exp`} name="exp" defaultValue={query.exp ?? ''}>
          <option value="">Any</option>
          {EXPERIENCE.map((y) => (
            <option key={y} value={y}>
              {y === 0 ? 'Fresher' : `${y} year${y === 1 ? '' : 's'}`}
            </option>
          ))}
        </Select>
      </Group>

      <Group label="Minimum salary" htmlFor={`${prefix}-salary`}>
        <Select id={`${prefix}-salary`} name="minSalary" defaultValue={query.minSalary ?? ''}>
          <option value="">Any</option>
          {SALARY.map((l) => (
            <option key={l} value={l}>
              ₹{l} lakh a year
            </option>
          ))}
        </Select>
      </Group>

      <Checks
        legend="Work mode"
        name="workMode"
        options={WORK_MODES.map((m) => [m, WORK_MODE_LABEL[m]])}
        checked={query.workMode}
      />
      <Checks
        legend="Job type"
        name="type"
        options={EMPLOYMENT_TYPES.map((t) => [t, EMPLOYMENT_TYPE_LABEL[t]])}
        checked={query.type}
      />

      <Group label="Posted" htmlFor={`${prefix}-posted`}>
        <Select id={`${prefix}-posted`} name="posted" defaultValue={query.posted ?? ''}>
          <option value="">Any time</option>
          {POSTED_WITHIN_DAYS.map((d) => (
            <option key={d} value={d}>
              {d === 1 ? 'Last 24 hours' : `Last ${d} days`}
            </option>
          ))}
        </Select>
      </Group>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="flex-1">
          Show jobs
        </Button>
        {active > 0 ? (
          <Link
            href={clearHref(query)}
            className="text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline"
          >
            Clear filters
          </Link>
        ) : null}
      </div>
    </form>
  );

  return (
    <>
      <details className="group rounded-xl border bg-card lg:hidden">
        <summary className="flex h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal className="size-4" aria-hidden />
          Filters
          {active > 0 ? (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
              {active}
            </span>
          ) : null}
        </summary>
        <div className="border-t p-4">{form('filters-sheet')}</div>
      </details>
      <aside aria-label="Filters" className="hidden rounded-xl border bg-card p-5 lg:block">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <SlidersHorizontal className="size-4" aria-hidden /> Filters
        </h2>
        {form('filters-side')}
      </aside>
    </>
  );
}

/** The filters that narrow the search, for the badge and "Clear filters". */
export function activeFilters(q: JobBoardQuery): number {
  return [
    q.exp !== null,
    q.minSalary !== null,
    q.workMode.length > 0,
    q.type.length > 0,
    q.posted !== null,
  ].filter(Boolean).length;
}

function clearHref(q: JobBoardQuery): string {
  const params = new URLSearchParams();
  if (q.q) params.set('q', q.q);
  if (q.location) params.set('location', q.location);
  const s = params.toString();
  return s ? `/jobs?${s}` : '/jobs';
}

function Group({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {children}
    </div>
  );
}

function Checks({
  legend,
  name,
  options,
  checked,
}: {
  legend: string;
  name: string;
  options: [string, string][];
  checked: string[];
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      {options.map(([value, label]) => (
        <label key={value} className="flex cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            name={name}
            value={value}
            defaultChecked={checked.includes(value)}
            className="size-4 accent-primary"
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
