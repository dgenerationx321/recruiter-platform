import { CircleAlert } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';

/**
 * Form field structure (shadcn "Field" pattern): visible label, optional hint, control, and an
 * error right under the control. Wire the control with `aria-describedby` and `aria-invalid`.
 */
export function Field({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('grid gap-1.5', className)} {...props} />;
}

export function FieldLabel({
  className,
  children,
  aside,
  ...props
}: ComponentProps<'label'> & { aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <label className={cn('text-sm font-semibold text-foreground', className)} {...props}>
        {children}
      </label>
      {aside}
    </div>
  );
}

export function FieldDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-sm text-muted-foreground', className)} {...props} />;
}

export function FieldError({ className, children, ...props }: ComponentProps<'p'>) {
  if (!children) return null;
  return (
    <p
      className={cn('flex items-start gap-1.5 text-sm font-medium text-destructive', className)}
      {...props}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
