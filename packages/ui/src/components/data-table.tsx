import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Skeleton } from './surfaces';

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Right-align numbers and actions. */
  align?: 'left' | 'right';
  /** Hidden on phones, where rows become cards. */
  hideOnMobile?: boolean;
  className?: string;
}

/**
 * Data table that reads well everywhere: a real <table> from 768px, and on phones each row
 * becomes a card (first column as the title, the rest as label/value pairs) instead of forcing
 * a sideways scroll.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  empty,
  caption,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  empty?: ReactNode;
  /** Accessible name for the table (visually hidden). */
  caption: string;
}) {
  if (loading) {
    return (
      <div className="grid gap-2" aria-busy aria-label={`Loading ${caption}`}>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-14" />
        ))}
      </div>
    );
  }
  if (rows.length === 0 && empty) return <>{empty}</>;

  const [first, ...rest] = columns;
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border bg-card shadow-card md:block">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b bg-subtle">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    'px-4 py-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase',
                    column.align === 'right' && 'text-right',
                    column.className,
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="border-b transition-colors last:border-0 hover:bg-subtle/70"
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      'px-4 py-3.5 align-middle',
                      column.align === 'right' && 'text-right',
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="grid grid-cols-1 gap-3 md:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} className="rounded-xl border bg-card p-4 shadow-card">
            {first ? <div className="mb-3">{first.cell(row)}</div> : null}
            <dl className="grid gap-2 text-sm">
              {rest
                .filter((column) => !column.hideOnMobile)
                .map((column) =>
                  column.align === 'right' && column.header === '' ? (
                    <div key={column.key} className="flex justify-end pt-1">
                      {column.cell(row)}
                    </div>
                  ) : (
                    <div key={column.key} className="flex items-center justify-between gap-4">
                      <dt className="text-muted-foreground">{column.header}</dt>
                      <dd className="min-w-0 text-right">{column.cell(row)}</dd>
                    </div>
                  ),
                )}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Empty state with a next step, never a blank area. */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-12 text-center">
      <span className="mb-4 flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary [&_svg]:size-6">
        {icon}
      </span>
      <p className="text-base font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
