'use client';

import { cn } from '../lib/cn';
import { type ReactNode, useId, useState } from 'react';

const fmt = new Intl.NumberFormat('en-IN');

export interface BarDatum {
  label: string;
  value: number;
  /** Extra line for the tooltip (e.g. the drop-off from the previous step). */
  note?: string | null;
  href?: string;
}

/**
 * One-series horizontal bars (magnitude): one hue, bars at most 20px thick with a 4px rounded
 * data end, the value at the tip in text ink, a hover/focus tooltip and a table view. No
 * legend: the title says what is plotted.
 */
export function BarList({
  data,
  label,
  valueLabel = 'Count',
  empty = 'Nothing to show yet.',
  format = (n: number) => fmt.format(n),
}: {
  data: BarDatum[];
  /** How values print (counts by default; e.g. rupees for money). */
  format?: (n: number) => string;
  /** What the chart shows; becomes the figure's accessible name. */
  label: string;
  valueLabel?: string;
  empty?: string;
}) {
  const id = useId();
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  if (data.every((d) => d.value === 0)) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <figure className="grid gap-2" aria-labelledby={`${id}-cap`}>
      <figcaption id={`${id}-cap`} className="sr-only">
        {label}
      </figcaption>
      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1 font-medium">Item</th>
              <th className="py-1 text-right font-medium">{valueLabel}</th>
              {data.some((d) => d.note) ? (
                <th className="py-1 text-right font-medium">Note</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-t">
                <td className="py-1.5">{d.label}</td>
                <td className="py-1.5 text-right tabular-nums">{format(d.value)}</td>
                {data.some((x) => x.note) ? (
                  <td className="py-1.5 text-right text-muted-foreground">{d.note ?? ''}</td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="grid gap-2.5">
          {data.map((d, i) => {
            const width = (d.value / max) * 100;
            const row = (
              <>
                <span className="truncate text-sm">{d.label}</span>
                <span className="relative flex h-5 items-center" aria-hidden>
                  <span
                    className={cn(
                      'h-5 rounded-r-[4px] bg-primary transition-opacity',
                      hover !== null && hover !== i && 'opacity-50',
                    )}
                    style={{ width: `${Math.max(width, d.value > 0 ? 1.5 : 0)}%` }}
                  />
                  <span className="ml-2 text-sm font-semibold tabular-nums">{format(d.value)}</span>
                </span>
              </>
            );
            const tip =
              hover === i ? (
                <span
                  role="tooltip"
                  className="pointer-events-none absolute top-full left-0 z-10 mt-1 rounded-lg border bg-card px-2.5 py-1.5 text-xs shadow-pop"
                >
                  <strong className="tabular-nums">{format(d.value)}</strong> {d.label}
                  {d.note ? <span className="block text-muted-foreground">{d.note}</span> : null}
                </span>
              ) : null;
            const common = {
              className:
                'relative grid grid-cols-[minmax(6rem,11rem)_1fr] items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring',
              onPointerEnter: () => setHover(i),
              onPointerLeave: () => setHover(null),
              onFocus: () => setHover(i),
              onBlur: () => setHover(null),
              'aria-label': `${d.label}: ${format(d.value)}${d.note ? `, ${d.note}` : ''}`,
            };
            return (
              <li key={d.label}>
                {d.href ? (
                  <a href={d.href} {...common}>
                    {row}
                    {tip}
                  </a>
                ) : (
                  <div tabIndex={0} {...common}>
                    {row}
                    {tip}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setTable((t) => !t)}
        className="justify-self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        {table ? 'Show chart' : 'Show as table'}
      </button>
    </figure>
  );
}

/** A headline number with an optional hint. */
export function StatTile({
  label,
  value,
  hint,
  tone = 'default',
  icon,
}: {
  label: string;
  value: number | string | null;
  hint?: ReactNode;
  tone?: 'default' | 'alert';
  icon?: ReactNode;
}) {
  return (
    <div className="grid gap-1 rounded-2xl border bg-card p-4">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground [&_svg]:size-4">
        {icon}
        {label}
      </p>
      <p
        className={cn(
          'text-2xl font-semibold tabular-nums tracking-tight',
          tone === 'alert' && 'text-destructive',
        )}
      >
        {value === null ? '—' : typeof value === 'number' ? fmt.format(value) : value}
      </p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** A titled card that holds one chart or list. */
export function Panel({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('grid content-start gap-4 rounded-2xl border bg-card p-5', className)}>
      <div className="grid gap-0.5">
        <h2 className="font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
