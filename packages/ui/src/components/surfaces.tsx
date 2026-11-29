import { cva, type VariantProps } from 'class-variance-authority';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('rounded-xl border bg-card text-card-foreground shadow-card', className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('grid gap-1 px-5 pt-5 sm:px-6 sm:pt-6', className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 className={cn('text-lg font-semibold tracking-tight', className)} {...props} />;
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-sm text-muted-foreground', className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('px-5 py-5 sm:px-6', className)} {...props} />;
}

const alertVariants = cva('flex gap-3 rounded-lg border px-4 py-3 text-sm', {
  variants: {
    tone: {
      info: 'border-primary/20 bg-primary-soft text-primary-soft-foreground',
      success: 'border-success/25 bg-success-soft text-success',
      warning: 'border-accent/30 bg-warning-soft text-warning-foreground',
      error: 'border-destructive/25 bg-destructive-soft text-destructive',
    },
  },
  defaultVariants: { tone: 'info' },
});

const ALERT_ICON = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert };

/** Inline message. Errors use role="alert" so screen readers announce them when they appear. */
export function Alert({
  tone = 'info',
  title,
  children,
  className,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof alertVariants> & { title?: ReactNode }) {
  const Icon = ALERT_ICON[tone ?? 'info'];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(alertVariants({ tone }), className)}
      {...props}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="grid gap-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="leading-relaxed">{children}</div> : null}
      </div>
    </div>
  );
}

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'bg-muted text-muted-foreground',
        brand: 'bg-primary-soft text-primary-soft-foreground',
        accent: 'bg-accent-soft text-accent-foreground',
        success: 'bg-success-soft text-success',
        danger: 'bg-destructive-soft text-destructive',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export function Badge({
  tone,
  className,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div aria-hidden className={cn('animate-pulse rounded-md bg-muted', className)} {...props} />
  );
}

export function Separator({
  className,
  label,
  ...props
}: ComponentProps<'div'> & { label?: string }) {
  if (!label) {
    return <div role="separator" className={cn('h-px w-full bg-border', className)} {...props} />;
  }
  return (
    <div
      role="separator"
      className={cn('flex items-center gap-3 text-xs text-muted-foreground', className)}
      {...props}
    >
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
